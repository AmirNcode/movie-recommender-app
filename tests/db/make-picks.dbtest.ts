import { ratingArgs } from '../../lib/ratings';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPicks } from '@/lib/recommendations/daily-picks';
import { makePicks, type RankResult } from '@/lib/recommendations/make-picks';
import { buildTasteProfile } from '@/lib/taste-profile';
import type { CardAction } from '@/types/cards';
import type { PicksResponse } from '@/types/picks';
import { admin, createTestUser, deleteTestUsers } from './helpers';

const TODAY = '2026-12-28';
const TOMORROW = '2026-12-29';
// A seed movie's genre is its id modulo 5, so these are all genre 0.
const GENRE_0 = [900005, 900010, 900015, 900020, 900025];

let user: Awaited<ReturnType<typeof createTestUser>>;
beforeEach(async () => {
  user = await createTestUser();
});
afterAll(deleteTestUsers);

async function act(action: CardAction, movies: number[]) {
  for (const movie of movies) {
    const { error } = await user.client.rpc('record_card_action', {
      p_op_id: randomUUID(),
      p_tmdb_movie_id: movie,
      ...ratingArgs(action),
    });
    expect(error).toBeNull();
  }
}
/** Movies saved long ago that are not in our catalogue, so have no embedding. */
async function saveUnknown(count: number) {
  const { error } = await admin.from('watchlists').insert(
    Array.from({ length: count }, (_, i) => ({ user_id: user.id, tmdb_movie_id: 800001 + i, movie_title: `Old ${i}` }))
  );
  expect(error).toBeNull();
}
function ready(response: PicksResponse) {
  if (response.status !== 'ready') throw new Error(`Expected picks, got ${response.status}`);
  return response;
}
const ids = (response: PicksResponse) => ready(response).picks.map((pick) => pick.tmdbId);
const answers = (picks: { tmdbId: number; reason: string }[]) =>
  vi.fn(async (): Promise<RankResult> => ({ answer: { picks }, promptTokens: 1200, outputTokens: 90 }));

describe('having enough to go on', () => {
  it('asks for more swipes below five movies, counting each movie once', async () => {
    await act('loved', GENRE_0.slice(0, 3));
    await act('want_to_watch', [GENRE_0[0], 900001]);
    expect(await makePicks(user.id, TODAY)).toEqual({ status: 'needs_swipes', remaining: 1 });
    expect(await loadPicks(user.id, TODAY)).toEqual({ status: 'needs_swipes', remaining: 1 });
  });

  it('asks for something they like when they liked nothing', async () => {
    await act('not_interested', GENRE_0.slice(0, 4));
    await act('disliked', [GENRE_0[4]]);
    expect(await makePicks(user.id, TODAY)).toEqual({ status: 'needs_positive' });
  });

  it('counts movies saved before this change', async () => {
    await saveUnknown(5);
    expect(await loadPicks(user.id, TODAY)).toEqual({ status: 'none' });
  });
});

describe('choosing', () => {
  it('picks what is close to their taste, and nothing they have dealt with', async () => {
    await act('loved', GENRE_0);
    await act('want_to_watch', [900030]);
    await act('not_interested', [900035]);
    const picks = ids(await makePicks(user.id, TODAY));
    expect(new Set(picks).size).toBe(5);
    // The closest movie is of the genre they love. The other four each bring another one.
    expect(picks[0] % 5).toBe(0);
    expect(new Set(picks.map((id) => id % 5)).size).toBe(5);
    for (const id of [...GENRE_0, 900030, 900035]) expect(picks).not.toContain(id);
  });

  it('does not repeat a movie the next day, but can after 30 days', async () => {
    await act('loved', GENRE_0);
    const first = ids(await makePicks(user.id, TODAY));
    const second = ids(await makePicks(user.id, TOMORROW));
    expect(second.filter((id) => first.includes(id))).toEqual([]);

    const { error } = await admin.from('daily_pick_sets').delete().eq('user_id', user.id).eq('pick_date', TOMORROW);
    expect(error).toBeNull();
    expect(ids(await makePicks(user.id, '2027-01-27')).sort()).toEqual(first.sort());
  });

  it('uses the answer from the AI, in its order, with full details', async () => {
    await act('loved', GENRE_0);
    // One movie of each genre from what was offered, the genre they love last.
    const chosen: number[] = [];
    const rank = async (prompt: string): Promise<RankResult> => {
      const offered = [...prompt.matchAll(/^- id (\d+):/gm)].map((match) => Number(match[1]));
      chosen.push(...[4, 3, 2, 1, 0].map((genre) => offered.findLast((id) => id % 5 === genre)!));
      return { answer: { picks: chosen.map((tmdbId) => ({ tmdbId, reason: `R${tmdbId}` })) }, promptTokens: 1, outputTokens: 1 };
    };
    const response = ready(await makePicks(user.id, TODAY, rank));
    expect(ids(response)).toEqual(chosen);
    expect(response.date).toBe(TODAY);
    const n = chosen[4] - 900000;
    expect(response.picks[4]).toEqual({
      tmdbId: chosen[4],
      title: `Seed Movie ${String(n).padStart(3, '0')}`,
      year: 1970 + (n % 55),
      director: `Seed Director ${n % 20}`,
      genre: 'Action',
      synopsis: `A made-up movie for testing, number ${n}.`,
      posterUrl: null,
      position: 5,
      reason: `R${chosen[4]}`,
      model: 'gemini-3.5-flash-lite',
      influences: [],
      mpaRating: null,
      decision: null,
    });
  });

  it('tells the AI what they like and which movies it may choose', async () => {
    await act('loved', GENRE_0);
    const rank = vi.fn(async (_prompt: string): Promise<RankResult> => ({ answer: null, promptTokens: null, outputTokens: null }));
    await makePicks(user.id, TODAY, rank);
    const prompt = rank.mock.calls[0][0];
    expect(prompt).toContain('Seed Movie 005');
    expect(prompt.match(/^- id \d+:/gm)).toHaveLength(30);
  });

  it('starts from the deck when it knows none of their movies', async () => {
    await saveUnknown(5);
    const filled = await admin.rpc('fill_queue_from_pool', { p_user_id: user.id, p_count: 10 });
    expect(filled.error).toBeNull();
    const queue = await admin
      .from('user_movie_queue')
      .select('tmdb_movie_id')
      .eq('user_id', user.id)
      .order('queue_rank');
    const rank = answers([]);
    const response = ready(await makePicks(user.id, TODAY, rank));
    const queued = queue.data!.map((row) => row.tmdb_movie_id);
    expect(ids(response)[0]).toBe(queued[0]);
    expect(new Set(response.picks.map((pick) => pick.genre)).size).toBe(5);
    expect(new Set(response.picks.map((pick) => pick.reason))).toEqual(
      new Set(['A popular pick while we learn your taste.'])
    );
    expect(rank).not.toHaveBeenCalled();
  });

  it('still finds five when the deck is empty', async () => {
    await saveUnknown(5);
    expect(ids(await makePicks(user.id, TODAY))).toHaveLength(5);
  });
});

describe('when something goes wrong', () => {
  beforeEach(() => act('loved', GENRE_0));

  it('gives five picks when the AI fails', async () => {
    const response = await makePicks(user.id, TODAY, () => Promise.reject(new Error('down')));
    expect(ids(response)).toHaveLength(5);
  });

  it('gives five picks when the AI is too slow, and stops waiting for it', async () => {
    let signal: AbortSignal | undefined;
    const never = (_prompt: string, given: AbortSignal) => {
      signal = given;
      return new Promise<RankResult>(() => {});
    };
    expect(ids(await makePicks(user.id, TODAY, never, 50))).toHaveLength(5);
    expect(signal?.aborted).toBe(true);
  });

  it('asks the AI once when two requests come at the same time', async () => {
    const rank = vi.fn(async (): Promise<RankResult> => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      return { answer: null, promptTokens: null, outputTokens: null };
    });
    const both = await Promise.all([makePicks(user.id, TODAY, rank), makePicks(user.id, TODAY, rank)]);
    expect(both.map((response) => response.status).sort()).toEqual(['making', 'ready']);
    expect(rank).toHaveBeenCalledTimes(1);
  });

  it('gives the day up after an error, so it can be tried again at once', async () => {
    const broken = async (): Promise<RankResult> => ({
      answer: {
        get picks(): never {
          throw new Error('broken');
        },
      },
      promptTokens: null,
      outputTokens: null,
    });
    await expect(makePicks(user.id, TODAY, broken)).rejects.toThrow('broken');
    expect(ids(await makePicks(user.id, TODAY))).toHaveLength(5);
  });
});

describe('five different movies', () => {
  const genresOf = (response: PicksResponse) => ready(response).picks.map((pick) => pick.genre?.split(', ')[0]);

  it('repairs an answer of five alike, keeping the first', async () => {
    await act('loved', GENRE_0);
    const alike = answers([900040, 900030, 900050, 900045, 900035].map((tmdbId) => ({ tmdbId, reason: `R${tmdbId}` })));
    const response = ready(await makePicks(user.id, TODAY, alike));
    expect(response.picks[0]).toMatchObject({ tmdbId: 900040, reason: 'R900040' });
    expect(new Set(genresOf(response)).size).toBe(5);
    expect(response.picks.slice(1).every((pick) => pick.reason === 'Something different from your usual picks.')).toBe(true);
  });

  it('looks past the closest hundred, and past a popular list of one genre', async () => {
    // Their ids are far above any real movie, which the local catalogue may hold.
    // 150 more of the genre they love: closer than anything else in the pool, and 60 are ranked above it.
    const { embedding } = (
      await admin.from('movies_cache').select('embedding').eq('tmdb_movie_id', GENRE_0[0]).single().throwOnError()
    ).data!;
    const extra = Array.from({ length: 150 }, (_, i) => 2_000_000_001 + i);
    await admin
      .from('movies_cache')
      .upsert(
        extra.map((id, i) => ({ tmdb_movie_id: id, title: `Extra ${id}`, genre: 'Action', embedding, pool_rank: i < 60 ? i - 200 : 1000 + i }))
      )
      .throwOnError();
    try {
      await act('loved', GENRE_0);
      const matches = await admin
        .rpc('match_candidates', { p_user_id: user.id, p_query: embedding!, p_count: 400 })
        .throwOnError();
      expect(matches.data!.length).toBeGreaterThan(200);
      const closest = await makePicks(user.id, TODAY);
      expect(genresOf(closest)[0]).toBe('Action');
      expect(new Set(genresOf(closest)).size).toBe(5);

      // Someone we know nothing about gets popular movies.
      user = await createTestUser();
      await saveUnknown(5);
      expect(new Set(genresOf(await makePicks(user.id, TODAY))).size).toBe(5);
    } finally {
      await admin.from('movies_cache').delete().in('tmdb_movie_id', extra).throwOnError();
    }
  });
});

describe('afterwards', () => {
  beforeEach(() => act('loved', GENRE_0));

  it('keeps the same five all day', async () => {
    const first = await makePicks(user.id, TODAY);
    const rank = answers([]);
    expect(await makePicks(user.id, TODAY, rank)).toEqual(first);
    expect(await loadPicks(user.id, TODAY)).toEqual(first);
    expect(rank).not.toHaveBeenCalled();
  });

  it('shows the newest five when the clock moves back a day', async () => {
    const newest = await makePicks(user.id, TOMORROW);
    expect(ready(newest).date).toBe(TOMORROW);
    expect(await makePicks(user.id, TODAY)).toEqual(newest);
    expect(await loadPicks(user.id, TODAY)).toEqual(newest);
  });

  it('logs five rows, with the tokens on the first only', async () => {
    await makePicks(user.id, TODAY, answers([]));
    const { data } = await admin.from('recommendations_log').select('*').eq('user_id', user.id);
    expect(data).toHaveLength(5);
    expect(data!.every((row) => row.engine === 'daily' && row.movie_title && row.reason)).toBe(true);
    expect(data!.filter((row) => row.prompt_tokens !== null)).toMatchObject([{ prompt_tokens: 1200, output_tokens: 90 }]);
  });

  it('says what they did with each pick, and how to undo it', async () => {
    const [a, b, c, d] = ids(await makePicks(user.id, TODAY));
    const op = randomUUID();
    const first = await user.client.rpc('record_card_action', { p_op_id: op, p_tmdb_movie_id: a, p_action: 'want_to_watch' });
    expect(first.error).toBeNull();
    await act('watched', [b, c]);
    expect((await user.client.rpc('forget_movie', { p_op_id: randomUUID(), p_tmdb_movie_id: b })).error).toBeNull();
    const old = await admin.from('watchlists').insert({ user_id: user.id, tmdb_movie_id: d, movie_title: 'x' });
    expect(old.error).toBeNull();

    const decisions = ready(await loadPicks(user.id, TODAY)).picks.map((pick) => pick.decision);
    expect(decisions).toEqual([
      { action: 'want_to_watch', opId: op },
      null,
      { action: 'watched', opId: expect.any(String) },
      { action: 'want_to_watch', opId: null },
      null,
    ]);
  });
});

it('builds taste from wanted and dismissed movies too, and counts a rated one once', async () => {
  await act('loved', [900005]);
  await act('want_to_watch', [900005, 900010]);
  await act('not_interested', [900015]);
  await saveUnknown(1);
  const profile = await buildTasteProfile(user.id, admin);
  const taste = (entries: { tmdbId: number }[]) => entries.map((entry) => entry.tmdbId);
  expect(taste(profile.loved)).toEqual([900005]);
  expect(taste(profile.wanted).sort()).toEqual([800001, 900010]);
  expect(taste(profile.notInterested)).toEqual([900015]);
});

it('keeps what they loved in view, however many movies they dismiss after', async () => {
  await act('loved', [900005]);
  const { error } = await admin.from('swipe_states').insert(
    Array.from({ length: 320 }, (_, i) => ({ user_id: user.id, tmdb_movie_id: 700000 + i, latest_action: 'not_interested' as const }))
  );
  expect(error).toBeNull();
  const profile = await buildTasteProfile(user.id, admin);
  expect(profile.loved.map((entry) => entry.tmdbId)).toEqual([900005]);
});

it('fails, rather than taking a failed read for no taste at all', async () => {
  const query: object = new Proxy(() => query, {
    get: (_, key) =>
      key === 'then'
        ? (done: (value: unknown) => void) => done({ data: null, error: { message: 'timeout' } })
        : () => query,
  });
  await expect(buildTasteProfile(user.id, { from: () => query } as never)).rejects.toThrow('timeout');
});

it('keeps older decisions out of popular picks even past a thousand rows', async () => {
  await act('not_interested', [900001]);
  await admin
    .from('swipe_states')
    .insert(
      Array.from({ length: 1001 }, (_, i) => ({
        user_id: user.id,
        tmdb_movie_id: 700000 + i,
        latest_action: 'not_interested' as const,
      }))
    )
    .throwOnError();
  await saveUnknown(5);
  const picks = ids(await makePicks(user.id, TODAY));
  expect(picks).toHaveLength(5);
  expect(picks).not.toContain(900001);
});

it('persists validated sources and identifies the local fallback on a mixed day', async () => {
  await act('loved', GENRE_0);
  const rank = async (prompt: string) => {
    const id = Number(prompt.match(/^- id (\d+):/m)?.[1]);
    return {
      answer: { picks: [{ tmdbId: id, reason: 'Like your favorite', influenceIds: [900005, 900005, 123] }] },
      outputTokens: 25, promptTokens: 400,
    };
  };
  const first = ready(await makePicks(user.id, TODAY, rank));
  expect(first.picks[0].influences?.map((movie) => movie.tmdbId)).toEqual([900005]);
  expect(first.picks[0].model).toBe('gemini-3.5-flash-lite');
  expect(first.picks[1].model).toBeNull();
  expect(await loadPicks(user.id, TODAY)).toEqual(first);
});
