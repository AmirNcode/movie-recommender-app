'use server';

import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logger';
import { loadDeck, refillDeck } from '@/lib/deck';
import { checkRateLimit } from '@/lib/rate-limit';
import { assertServerEnv } from '@/lib/env';
import { getClientIp } from '@/lib/request-ip';
import type { MovieCard } from '@/types/cards';
import type { MovieCandidate } from '@/types/movie';
import type { ActionFailure, ActionResult } from '@/types/actions';

// Throws on first server-side import at runtime if required env is missing.
assertServerEnv();

async function checkActionRateLimit(
  action: 'getQueuedMovies' | 'refillQueuedMovies',
  userId: string
): Promise<ActionFailure | null> {
  const ip = await getClientIp();
  const result = await checkRateLimit(ip, action, userId);
  if (!result.allowed) {
    return {
      ok: false,
      code: 'rate_limited',
      message: `Rate limit exceeded. Please try again in ${result.retryAfter} seconds.`,
      retryAfter: result.retryAfter,
    };
  }
  return null;
}

async function resolveUserId(): Promise<{ ok: true; userId: string } | ActionFailure> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { ok: false, code: 'unauthorized', message: 'Please sign in to continue.' };
  }
  return { ok: true, userId: user.id };
}

/** The old swipe screen expects text and numbers where a card has null. */
function toMovieCandidate(card: MovieCard): MovieCandidate {
  return {
    tmdbId: card.tmdbId,
    title: card.title,
    year: card.year ?? 0,
    director: card.director ?? 'Unknown Director',
    genre: card.genre ?? 'Unknown Genre',
    synopsis: card.synopsis,
    posterUrl: card.posterUrl ?? undefined,
  };
}

export async function getQueuedMovies(limit?: number): Promise<ActionResult<MovieCandidate[]>> {
  const auth = await resolveUserId();
  if (!auth.ok) return auth;
  const denied = await checkActionRateLimit('getQueuedMovies', auth.userId);
  if (denied) return denied;

  try {
    return { ok: true, data: (await loadDeck(auth.userId, limit)).map(toMovieCandidate) };
  } catch (error) {
    logger.error('GET_QUEUED_MOVIES_FAILED', { error: String(error) });
    return { ok: false, code: 'load_failed', message: 'Failed to load movies. Please try again.' };
  }
}

export async function refillQueuedMovies(): Promise<ActionResult<MovieCandidate[]>> {
  const auth = await resolveUserId();
  if (!auth.ok) return auth;
  const denied = await checkActionRateLimit('refillQueuedMovies', auth.userId);
  if (denied) return denied;

  try {
    return { ok: true, data: (await refillDeck(auth.userId)).map(toMovieCandidate) };
  } catch (error) {
    logger.error('REFILL_QUEUED_MOVIES_FAILED', { error: String(error) });
    return { ok: false, code: 'load_failed', message: 'Failed to load movies. Please try again.' };
  }
}
