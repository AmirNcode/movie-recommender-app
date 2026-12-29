import 'server-only';

import { after } from 'next/server';
import { logger } from '@/lib/logger';
import { toMovieCard } from '@/lib/movie-card';
import {
  getActiveQueueForUser,
  getCachedMoviesByIds,
  getQueueConfig,
  getQueueState,
  upsertMoviesCache,
} from '@/lib/movie-queue';
import { createAdminClient } from '@/lib/supabase/admin';
import { discoverCandidateIds, hydrateMoviesInChunks } from '@/lib/tmdb-discovery';
import { getQueueFilterArgs } from '@/lib/user-preferences';
import type { MovieCard } from '@/types/cards';

const { targetSize, lowWatermark, deliverBatchSize } = getQueueConfig();

/**
 * The next movies to swipe. A deck that runs low is topped up after the
 * answer. Only an empty one makes the person wait, and for one batch.
 */
export async function loadDeck(userId: string, limit = deliverBatchSize): Promise<MovieCard[]> {
  const [state, cards] = await Promise.all([getQueueState(userId), readCards(userId, limit)]);
  if (cards.length === 0) return refillDeck(userId, limit);

  if (state.activeCount < lowWatermark) {
    after(() => fillQueueForUser(userId, targetSize - state.activeCount));
  }
  return cards;
}

/** Adds a batch, and more after the answer. */
export async function refillDeck(userId: string, limit = deliverBatchSize): Promise<MovieCard[]> {
  await fillQueueForUser(userId, deliverBatchSize);
  after(() => fillQueueForUser(userId, targetSize - deliverBatchSize));
  return readCards(userId, limit);
}

async function readCards(userId: string, limit: number): Promise<MovieCard[]> {
  // A stale queue can survive a failed discard or a concurrent refill.
  const [queued, filters] = await Promise.all([getActiveQueueForUser(userId, limit), getQueueFilterArgs(userId)]);
  const movies = queued.filter((movie) =>
    (!filters.ratings.length || filters.ratings.includes(movie.mpaRating ?? '')) &&
    (!filters.genres || movie.genre.split(', ').some((genre) => filters.genres?.includes(genre)))
  );
  return movies.map((movie) =>
    toMovieCard({
      tmdb_movie_id: movie.tmdbId,
      title: movie.title,
      mpa_rating: movie.mpaRating,
      year: movie.year,
      director: movie.director,
      genre: movie.genre,
      synopsis: movie.synopsis,
      poster_url: movie.posterUrl ?? null,
    })
  );
}

async function getExcludedMovieIds(userId: string): Promise<Set<number>> {
  const admin = createAdminClient();
  const excluded = new Set<number>();
  if (!admin) return excluded;

  const [statesRes, queueRes, watchlistRes] = await Promise.all([
    admin.from('swipe_states').select('tmdb_movie_id').eq('user_id', userId),
    admin
      .from('user_movie_queue')
      .select('tmdb_movie_id')
      .eq('user_id', userId)
      .is('consumed_at', null)
      .is('discarded_at', null),
    admin.from('watchlists').select('tmdb_movie_id').eq('user_id', userId),
  ]);

  for (const row of statesRes.data ?? []) excluded.add(row.tmdb_movie_id);
  for (const row of queueRes.data ?? []) excluded.add(row.tmdb_movie_id);
  for (const row of watchlistRes.data ?? []) excluded.add(row.tmdb_movie_id);

  return excluded;
}

/**
 * S10 fast path: fill the queue from the shared candidate pool with a single
 * SQL round-trip (no TMDB calls). Returns how many rows were enqueued.
 */
async function fillQueueFromPool(userId: string, minimumToAdd: number): Promise<number> {
  const admin = createAdminClient();
  if (!admin || minimumToAdd <= 0) return 0;

  // S8: honor the user's saved genre filter (decade/rating are Pro-gated and
  // always come back null pre-S14 — see lib/user-preferences.ts).
  const filters = await getQueueFilterArgs(userId);

  const { data, error } = await admin.rpc('fill_queue_from_pool', {
    p_user_id: userId,
    p_count: minimumToAdd,
    p_year_from: filters.yearFrom ?? undefined,
    p_year_to: filters.yearTo ?? undefined,
    p_min_vote: filters.minVote ?? undefined,
    p_genres: filters.genres ?? undefined,
  });

  if (error) {
    logger.warn('QUEUE_REFILL_FROM_POOL_FAILED', { error: error.message, userId });
    return 0;
  }

  return typeof data === 'number' ? data : 0;
}

/**
 * Legacy runtime TMDB discovery. Superseded by the shared pool (S10); retained
 * only as the POOL_EXHAUSTED fallback when the pool can't satisfy the request.
 */
async function fillQueueFromTmdbDiscovery(userId: string, minimumToAdd: number): Promise<void> {
  const admin = createAdminClient();
  const apiKey = process.env.TMDB_API_KEY;
  if (!admin || !apiKey || minimumToAdd <= 0) return;

  const excluded = await getExcludedMovieIds(userId);
  const discovered = await discoverCandidateIds(apiKey, excluded, Math.ceil(minimumToAdd * 1.5));
  if (discovered.length === 0) return;

  const cachedMap = await getCachedMoviesByIds(discovered.map((item) => item.tmdbId));
  const missing = discovered.filter((item) => !cachedMap.has(item.tmdbId));

  const hydrated = await hydrateMoviesInChunks(apiKey, missing);

  if (hydrated.length > 0) {
    await upsertMoviesCache(hydrated);
    for (const movie of hydrated) {
      cachedMap.set(movie.tmdbId, movie);
    }
  }

  const enqueuePayload = discovered
    .flatMap((item) => {
      const cached = cachedMap.get(item.tmdbId);
      if (!cached) return [];
      return [{ tmdb_movie_id: item.tmdbId, source_tier: item.tier }];
    })
    .slice(0, minimumToAdd);

  if (enqueuePayload.length === 0) return;

  const { error } = await admin.rpc('enqueue_user_movies', {
    p_user_id: userId,
    p_movies: enqueuePayload,
  });

  if (error) {
    logger.warn('QUEUE_REFILL_FAILED', { error: error.message, userId });
  }
}

/**
 * Fills a user's queue with `minimumToAdd` cards. Pool-first (zero TMDB calls);
 * only when the shared pool is short of the request does it fall back to the
 * legacy runtime discovery path, logging POOL_EXHAUSTED so the shortfall is
 * observable and the cron pool size can be tuned.
 */
async function fillQueueForUser(userId: string, minimumToAdd: number): Promise<void> {
  if (minimumToAdd <= 0) return;

  const insertedFromPool = await fillQueueFromPool(userId, minimumToAdd);
  const remaining = minimumToAdd - insertedFromPool;
  if (remaining <= 0) return;

  // Local fixtures should never start a live discovery job.
  if (process.env.NEXT_DIST_DIR === '.next-local') return;
  const filters = await getQueueFilterArgs(userId);
  if (filters.ratings.length || filters.genres) return;
  logger.warn('POOL_EXHAUSTED', {
    userId,
    requested: minimumToAdd,
    filledFromPool: insertedFromPool,
    remaining,
  });

  await fillQueueFromTmdbDiscovery(userId, remaining);
}
