/**
 * Server-side taste profile shared by the recommendation engines (S5/S11) and
 * Cinema DNA (S16). Built from persisted swipe state so it survives page
 * reloads and cannot be spoofed or bloated by the client.
 */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { getCachedMoviesByIds } from '@/lib/movie-queue';
import { sanitiseForPrompt } from '@/lib/sanitise';
import type { Database } from '@/types/supabase';

const RATINGS = ['loved', 'watched', 'disliked', 'meh'] as const;

/** Minimal movie metadata used to describe the user's taste to the model. */
export type TasteEntry = {
  tmdbId: number;
  title: string;
  year: number;
  director: string;
  genre: string;
};

/** Server-built taste profile, partitioned by the user's latest action. */
export type TasteProfile = {
  loved: TasteEntry[];
  watched: TasteEntry[];
  disliked: TasteEntry[];
  /** On the watchlist, without a rating: a rated movie counts by its rating. */
  wanted: TasteEntry[];
  /** Swiped away as not for them. */
  notInterested: TasteEntry[];
  unwatched: TasteEntry[];
  /** Titles to exclude from the recommendation (most-recent 60 seen). */
  seenTitles: string[];
};

/**
 * Builds a rich metadata string for a taste entry to give Gemini context
 * beyond just the title (genre, director, year). Every DB-sourced string is
 * run through sanitiseForPrompt (titles/synopses originated from client/TMDB).
 */
export function tasteLabel(entry: TasteEntry): string {
  const parts = [sanitiseForPrompt(entry.title)];
  if (entry.year) parts.push(`(${entry.year})`);
  if (entry.director && entry.director !== 'Unknown Director') {
    parts.push(`dir. ${sanitiseForPrompt(entry.director)}`);
  }
  if (entry.genre) parts.push(`[${sanitiseForPrompt(entry.genre)}]`);
  return parts.join(' ');
}

/** The taste-profile list sections shared by prompt builders. */
export function tasteSectionsText(profile: TasteProfile): string {
  return `LOVED (highly rated by user):
${profile.loved.length ? profile.loved.map(tasteLabel).join('\n') : 'None yet'}

WATCHED AND LIKED (neutral positive):
${profile.watched.length ? profile.watched.map(tasteLabel).join('\n') : 'None yet'}

DISLIKED:
${profile.disliked.length ? profile.disliked.map(tasteLabel).join('\n') : 'None yet'}

WANTS TO WATCH:
${profile.wanted.length ? profile.wanted.map(tasteLabel).join('\n') : 'None yet'}

NOT FOR THEM (judged from the poster, not seen):
${profile.notInterested.length ? profile.notInterested.map(tasteLabel).join('\n') : 'None yet'}

HAVEN'T WATCHED (swiped past):
${profile.unwatched.length ? profile.unwatched.map(tasteLabel).join('\n') : 'None yet'}`;
}

/**
 * Builds the user's taste profile server-side from persisted swipe state.
 *
 * Metadata for each rated movie is hydrated from movies_cache first, then
 * falls back to the most-recent swipe_events row (covers recommendation-
 * sourced swipes that never entered the discovery cache). Without a `client`,
 * reads use the request's own, so RLS restricts rows to the caller.
 */
export async function buildTasteProfile(
  userId: string,
  client?: SupabaseClient<Database>
): Promise<TasteProfile> {
  const supabase = client ?? (await createClient());

  const newestStates = (kind: 'rated' | 'other') => {
    const states = supabase
      .from('swipe_states')
      .select('tmdb_movie_id, latest_action, updated_at')
      .eq('user_id', userId);
    return (kind === 'rated' ? states.in('latest_action', RATINGS) : states.not('latest_action', 'in', `(${RATINGS})`))
      .order('updated_at', { ascending: false })
      .limit(kind === 'rated' ? 300 : 120);
  };

  // Ratings are read apart from the rest. Most swipes dismiss a movie, and
  // enough of them would push out everything the person loved.
  const [ratings, others, saved] = await Promise.all([
    newestStates('rated'),
    newestStates('other'),
    supabase
      .from('watchlists')
      .select('tmdb_movie_id, movie_title, movie_year, movie_director, movie_genre')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(300),
  ]);

  // Someone whose movies could not be read is not someone without taste.
  const error = ratings.error ?? others.error ?? saved.error;
  if (error) throw new Error(`Could not read the taste profile: ${error.message}`);

  const stateRows = [...(ratings.data ?? []), ...(others.data ?? [])].sort(
    (a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)
  );
  const savedRows = saved.data ?? [];
  const ids = [...new Set([...stateRows, ...savedRows].map((row) => row.tmdb_movie_id))];

  const metadata = new Map<number, TasteEntry>();

  if (ids.length > 0) {
    const cachedMap = await getCachedMoviesByIds(ids);
    for (const id of ids) {
      const cached = cachedMap.get(id);
      if (cached) {
        metadata.set(id, {
          tmdbId: id,
          title: cached.title,
          year: cached.year,
          director: cached.director,
          genre: cached.genre,
        });
      }
    }

    const missingIds = ids.filter((id) => !metadata.has(id));
    if (missingIds.length > 0) {
      const { data: events } = await supabase
        .from('swipe_events')
        .select('tmdb_movie_id, movie_title, movie_year, movie_director, movie_genre, created_at')
        .eq('user_id', userId)
        .in('tmdb_movie_id', missingIds)
        .order('created_at', { ascending: false });

      for (const row of events ?? []) {
        // Rows are newest-first; keep only the most recent per movie.
        if (metadata.has(row.tmdb_movie_id) || !row.movie_title) continue;
        metadata.set(row.tmdb_movie_id, {
          tmdbId: row.tmdb_movie_id,
          title: row.movie_title,
          year: row.movie_year ?? 0,
          director: row.movie_director ?? 'Unknown Director',
          genre: row.movie_genre ?? 'Unknown Genre',
        });
      }
    }

    for (const row of savedRows) {
      if (metadata.has(row.tmdb_movie_id) || !row.movie_title) continue;
      metadata.set(row.tmdb_movie_id, {
        tmdbId: row.tmdb_movie_id,
        title: row.movie_title,
        year: row.movie_year ?? 0,
        director: row.movie_director ?? 'Unknown Director',
        genre: row.movie_genre ?? 'Unknown Genre',
      });
    }
  }

  const loved: TasteEntry[] = [];
  const watched: TasteEntry[] = [];
  const disliked: TasteEntry[] = [];
  const notInterested: TasteEntry[] = [];
  const unwatched: TasteEntry[] = [];
  const rated = new Set<number>();
  const seenTitles: string[] = [];

  // stateRows are ordered newest-first, so the partitions and seenTitles
  // are naturally most-recent-first before capping.
  for (const state of stateRows) {
    if (RATINGS.some((rating) => rating === state.latest_action)) rated.add(state.tmdb_movie_id);
    const entry = metadata.get(state.tmdb_movie_id);
    if (!entry) continue;
    seenTitles.push(sanitiseForPrompt(entry.title));
    switch (state.latest_action) {
      case 'loved':
        loved.push(entry);
        break;
      case 'watched':
        watched.push(entry);
        break;
      case 'disliked':
        disliked.push(entry);
        break;
      case 'not_interested':
        notInterested.push(entry);
        break;
      case 'unwatched':
        unwatched.push(entry);
        break;
    }
  }

  const wanted = savedRows.flatMap((row) => {
    const entry = metadata.get(row.tmdb_movie_id);
    return entry && !rated.has(row.tmdb_movie_id) ? [entry] : [];
  });

  return {
    loved: loved.slice(0, 60),
    watched: watched.slice(0, 60),
    disliked: disliked.slice(0, 60),
    wanted: wanted.slice(0, 60),
    notInterested: notInterested.slice(0, 60),
    unwatched: unwatched.slice(0, 60),
    seenTitles: seenTitles.slice(0, 60),
  };
}
