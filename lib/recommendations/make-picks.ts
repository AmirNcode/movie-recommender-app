import 'server-only';

import { GoogleGenAI, Type } from '@google/genai';
import { TASTE_WEIGHTS, computeTasteVector, fromVectorLiteral, toVectorLiteral } from '@/lib/embeddings';
import { addDays } from '@/lib/local-date';
import { logger } from '@/lib/logger';
import { sanitiseForPrompt } from '@/lib/sanitise';
import { buildTasteProfile, tasteSectionsText, type TasteProfile } from '@/lib/taste-profile';
import type { PicksResponse } from '@/types/picks';
import { MAX_REASON, PICKS_PER_DAY, choosePicks, type Candidate, type ChosenPick, type Popular } from './choose-picks';
import { RankTimeout, rankFailure } from './rank-failure';
import { fillVaried, rejectedGenres, shortlist } from './variety';
import { adminClient, findSet, loadPicks, must, type Admin } from './daily-picks';

const MODEL = 'gemini-3.5-flash-lite';
const RANK_TIMEOUT_MS = 20_000;
/** Matches to fetch: enough that every genre is among them. The most the database gives. */
const MATCH_COUNT = 400;
/** What the AI chooses from, with at most so many of one main genre. */
const CANDIDATE_COUNT = 30;
const PER_GENRE = 4;
/** Popular movies to choose five different ones from. */
const POPULAR_COUNT = 100;
/** More than the pool holds, and what the database returns at most. */
const POOL_LIMIT = 1000;
const NO_REPEAT_DAYS = 30;

const LEARNING_REASON = 'A popular pick while we learn your taste.';

export type RankResult = { answer: unknown; promptTokens: number | null; outputTokens: number | null };
export type Rank = (prompt: string, signal: AbortSignal) => Promise<RankResult>;

/**
 * Makes the day's five picks, or returns what loadPicks would when they exist,
 * someone else is making them, or there is too little to go on. Spends at most
 * one AI request, and still gives five picks when that fails.
 */
export async function makePicks(
  userId: string,
  date: string,
  rank: Rank | null = defaultRank(),
  timeoutMs = RANK_TIMEOUT_MS
): Promise<PicksResponse> {
  const current = await loadPicks(userId, date);
  if (current.status !== 'none') return current;

  const admin = adminClient();
  // A later day that was given up halfway is finished first: see loadPicks.
  const day = (await findSet(admin, userId, date))?.date ?? date;
  const claim = must(await admin.rpc('claim_daily_pick_set', { p_user_id: userId, p_date: day }));
  if (claim === 'making') return { status: 'making' };
  if (claim !== 'claimed') return loadPicks(userId, date);

  try {
    const { picks, usage } = await pickMovies(admin, userId, day, rank, timeoutMs);
    if (picks.length === 0) throw new Error('No movies left to pick from');

    const saved = must(
      await admin.rpc('save_daily_picks', {
        p_user_id: userId,
        p_date: day,
        p_picks: picks.map(pickRow),
      })
    );
    const response = await loadPicks(userId, day);
    if (saved) await logPicks(admin, userId, response, usage);
    return response;
  } catch (error) {
    await admin.rpc('release_daily_pick_set', { p_user_id: userId, p_date: day });
    throw error;
  }
}

function pickRow(pick: ChosenPick) {
  return {
    tmdb_movie_id: pick.tmdbId,
    reason: pick.reason,
    model: pick.ranked ? MODEL : null,
    influence_ids: pick.influenceIds ?? [],
  };
}

async function pickMovies(
  admin: Admin,
  userId: string,
  day: string,
  rank: Rank | null,
  timeoutMs: number
): Promise<{ picks: ChosenPick[]; usage: RankResult | null }> {
  const [profile, recentRows] = await Promise.all([
    buildTasteProfile(userId, admin),
    admin
      .from('daily_picks')
      .select('tmdb_movie_id')
      .eq('user_id', userId)
      .gt('pick_date', addDays(day, -NO_REPEAT_DAYS)),
  ]);
  const recent = new Set(must(recentRows).map((row) => row.tmdb_movie_id));

  // Never send the local deck's synthetic fixtures to Gemini.
  if (process.env.NEXT_DIST_DIR === '.next-local' && process.env.RECS_ENGINE === 'gemini') {
    for (const group of ['loved', 'watched', 'wanted', 'disliked', 'notInterested', 'unwatched'] as const) {
      profile[group] = profile[group].filter((movie) => !/^Seed Movie [0-9]+$/.test(movie.title));
    }
  }
  const avoid = rejectedGenres(profile);
  const [candidates, popular] = await Promise.all([
    closestMovies(admin, userId, profile, recent),
    popularMovies(admin, userId, recent),
  ]);
  if (!candidates) {
    const picks = fillVaried([], popular, PICKS_PER_DAY, avoid);
    return { picks: picks.map(({ tmdbId }) => ({ tmdbId, reason: LEARNING_REASON })), usage: null };
  }

  const offered = shortlist(candidates, CANDIDATE_COUNT, PER_GENRE);
  const usage = rank && offered.length > 0 ? await rankInTime(rank, picksPrompt(profile, offered), timeoutMs) : null;
  const anchors = [...profile.loved, ...profile.watched, ...profile.wanted];
  const picks = choosePicks(usage?.answer, candidates, anchors.map((m) => m.title), anchors, {
    offered: new Set(offered.map((movie) => movie.tmdbId)),
    avoid,
    popular,
  });
  return { picks, usage };
}

/** Null when we have no embedding for anything the person likes. */
async function closestMovies(
  admin: Admin,
  userId: string,
  profile: TasteProfile,
  recent: Set<number>
): Promise<Candidate[] | null> {
  const weights = new Map<number, number>([
    ...profile.loved.map((entry) => [entry.tmdbId, TASTE_WEIGHTS.loved] as const),
    ...profile.watched.map((entry) => [entry.tmdbId, TASTE_WEIGHTS.watched] as const),
    ...profile.wanted.map((entry) => [entry.tmdbId, TASTE_WEIGHTS.want_to_watch] as const),
    ...profile.disliked.map((entry) => [entry.tmdbId, TASTE_WEIGHTS.disliked] as const),
    ...profile.notInterested.map((entry) => [entry.tmdbId, TASTE_WEIGHTS.not_interested] as const),
  ]);

  const rows = must(
    await admin
      .from('movies_cache')
      .select('tmdb_movie_id, embedding')
      .in('tmdb_movie_id', [...weights.keys()])
      .not('embedding', 'is', null)
  );
  const entries = rows.flatMap((row) => {
    const embedding = fromVectorLiteral(row.embedding);
    return embedding ? [{ embedding, weight: weights.get(row.tmdb_movie_id) ?? 0 }] : [];
  });
  if (!entries.some((entry) => entry.weight > 0)) return null;
  const taste = computeTasteVector(entries);
  if (!taste) return null;

  const matches = must(
    await admin.rpc('match_candidates', {
      p_user_id: userId,
      p_query: toVectorLiteral(taste),
      p_count: MATCH_COUNT,
    })
  );
  return matches
    .filter((match) => !recent.has(match.tmdb_movie_id))
    .filter((match) => process.env.RECS_ENGINE !== 'gemini' || !/^Seed Movie [0-9]+$/.test(match.title))
    .map((match) => ({
      tmdbId: match.tmdb_movie_id,
      title: match.title,
      year: match.year,
      genre: match.genre,
      synopsis: match.synopsis,
    }));
}

/** The next movies in the person's deck, then the most popular ones, without any they know. */
async function popularMovies(admin: Admin, userId: string, skip: Set<number>): Promise<Popular[]> {
  const [deck, pool] = await Promise.all([
    admin
      .from('user_movie_queue')
      .select('tmdb_movie_id')
      .eq('user_id', userId)
      .is('consumed_at', null)
      .is('discarded_at', null)
      .order('queue_rank')
      .limit(200),
    admin.from('movies_cache').select('tmdb_movie_id').not('pool_rank', 'is', null).order('pool_rank').limit(POOL_LIMIT),
  ]);
  const ids = [...new Set([...must(deck), ...must(pool)].map((row) => row.tmdb_movie_id))];

  // Bound each request by candidates, not by the person's lifetime history.
  // Small batches fit in the URL and stay below the database response cap.
  const result: Popular[] = [];
  const batchSize = 100;
  for (let offset = 0; offset < ids.length && result.length < POPULAR_COUNT; offset += batchSize) {
    const batch = ids.slice(offset, offset + batchSize).filter((id) => !skip.has(id));
    if (!batch.length) continue;
    const [states, saved, details] = await Promise.all([
      admin.from('swipe_states').select('tmdb_movie_id').eq('user_id', userId).in('tmdb_movie_id', batch),
      admin.from('watchlists').select('tmdb_movie_id').eq('user_id', userId).in('tmdb_movie_id', batch),
      admin.from('movies_cache').select('tmdb_movie_id, title, genre').in('tmdb_movie_id', batch),
    ]);
    const known = new Set([...must(states), ...must(saved)].map((row) => row.tmdb_movie_id));
    const movies = new Map(must(details).map((row) => [row.tmdb_movie_id, row]));
    for (const id of batch) {
      const movie = movies.get(id);
      if (movie && !known.has(id)) result.push({ tmdbId: id, title: movie.title, genre: movie.genre });
    }
  }
  return result;
}

async function rankInTime(rank: Rank, prompt: string, timeoutMs: number): Promise<RankResult | null> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      rank(prompt, controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new RankTimeout()), timeoutMs);
      }),
    ]);
  } catch (error) {
    logger.warn('DAILY_PICKS_RANK_FAILED', { model: MODEL, ...rankFailure(error) });
    return null;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

function picksPrompt(profile: TasteProfile, candidates: Candidate[]): string {
  const lines = candidates.map((movie) => {
    const year = movie.year ? ` (${movie.year})` : '';
    const genre = movie.genre ? ` [${sanitiseForPrompt(movie.genre)}]` : '';
    const synopsis = movie.synopsis ? ` — ${sanitiseForPrompt(movie.synopsis)}` : '';
    return `- id ${movie.tmdbId}: ${sanitiseForPrompt(movie.title)}${year}${genre}${synopsis}`;
  });

  return `
You recommend movies. From the candidates, choose the FIVE this person is most
likely to enjoy tonight.

## Their taste

${tasteSectionsText(profile)}

## Positive influences (reference only, never recommend these)
${[...profile.loved, ...profile.watched, ...profile.wanted].map((m) => m.tmdbId + ' ' + sanitiseForPrompt(m.title)).join('\n')}

## Candidates (choose only from these, by id)

${lines.join('\n')}

## Instructions

1. Choose five different ids from the candidates, best first.
2. No two may have the same first genre, share more than one genre, or belong to
   the same series or franchise. Vary the tone and era too.
3. Do not simply choose the most famous ones.
4. For each, write a "reason" of at most ${MAX_REASON} characters, speaking to the
   person as "you". Connect a specific theme, style or feeling to a movie they
   loved or liked. If only saved movies are relevant, refer to their interest
   without implying they watched them. Avoid spoilers and generic praise.
5. Return influenceIds for the one to three positive movies that led to each
   choice. Use only ids from Positive influences and name at least one in the reason.
`.trim();
}

/** Local tests and unconfigured previews stay on similarity ranking. */
function defaultRank(): Rank | null {
  if (process.env.RECS_ENGINE === 'closest' || process.env.GEMINI_API_KEY === 'unused-locally') return null;
  return async (prompt, abortSignal) => {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        abortSignal,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            picks: {
              type: Type.ARRAY,
              minItems: String(PICKS_PER_DAY),
              maxItems: String(PICKS_PER_DAY),
              items: {
                type: Type.OBJECT,
                properties: {
                  tmdbId: { type: Type.INTEGER },
                  reason: { type: Type.STRING },
                  influenceIds: { type: Type.ARRAY, items: { type: Type.INTEGER }, minItems: '1', maxItems: '3' },
                },
                required: ['tmdbId', 'reason', 'influenceIds'],
              },
            },
          },
          required: ['picks'],
        },
      },
    });
    return {
      answer: response.text ? JSON.parse(response.text) : null,
      promptTokens: response.usageMetadata?.promptTokenCount ?? null,
      outputTokens: response.usageMetadata?.candidatesTokenCount ?? null,
    };
  };
}

/** Best effort: the person already has their picks. */
async function logPicks(admin: Admin, userId: string, response: PicksResponse, usage: RankResult | null) {
  if (response.status !== 'ready') return;
  const { error } = await admin.from('recommendations_log').insert(
    response.picks.map((pick, index) => ({
      user_id: userId,
      tmdb_movie_id: pick.tmdbId,
      movie_title: pick.title.slice(0, 300),
      reason: pick.reason,
      engine: 'daily',
      prompt_tokens: index === 0 ? (usage?.promptTokens ?? null) : null,
      output_tokens: index === 0 ? (usage?.outputTokens ?? null) : null,
    }))
  );
  if (error) logger.warn('DAILY_PICKS_LOG_FAILED', { error: error.message });
}
