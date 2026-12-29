'use server';
import { loadMovieDetails } from '@/lib/movie-details';
import type { ActionResult } from '@/types/actions';
import { checkRateLimit } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';
import { createClient } from '@/lib/supabase/server';
import { validateMovie } from '@/lib/validate-movie';
import { getClientIp } from '@/lib/request-ip';

type ShareRecommendationInput = {
  tmdbId: number;
};

/**
 * Persists a snapshot of a recommendation and returns its public share path.
 *
 * The row is inserted through the user-scoped client so the RLS insert policy
 * ties it to the authenticated owner; the resulting `/r/<id>` page is publicly
 * readable (see the S2 migration for the public-SELECT rationale). All text is
 * validated/truncated and the poster is dropped unless it is a TMDB image URL,
 * reusing the F6 {@link validateMovie} guard.
 */
export async function shareRecommendation(rec: ShareRecommendationInput): Promise<ActionResult<{ url: string }>> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, code: 'unauthorized', message: 'Please sign in to continue.' };
  }

  const ip = await getClientIp();
  const rateCheck = await checkRateLimit(ip, 'shareRecommendation', user.id);
  if (!rateCheck.allowed) {
    return {
      ok: false,
      code: 'rate_limited',
      message: `Rate limit exceeded. Please try again in ${rateCheck.retryAfter} seconds.`,
      retryAfter: rateCheck.retryAfter,
    };
  }

  try {
    // Use the signed-in person's saved reason. Never publish caller-supplied copy.
    const details = await loadMovieDetails(supabase, rec.tmdbId);
    if (!details?.reason)
      return { ok: false, code: 'validation', message: 'This movie has no recommendation to share.' };
    const validated = validateMovie({
      ...details,
      year: details.year ?? 0,
      director: details.director ?? '',
      genre: details.genre ?? '',
      posterUrl: details.posterUrl ?? undefined,
      recommendationReason: details.reason,
    });
    if (!validated.ok) return validated;
    const clean = validated.movie;

    const { data, error } = await supabase
      .from('shared_recommendations')
      .insert({
        user_id: user.id,
        tmdb_movie_id: clean.tmdbId,
        movie_title: clean.title || 'Untitled',
        movie_year: clean.year || null,
        poster_url: clean.posterUrl ?? null,
        reason: clean.recommendationReason ?? null,
      })
      .select('id')
      .single();

    if (error || !data) {
      logger.warn('SHARE_REC_INSERT_FAILED', { error: error?.message });
      return { ok: false, code: 'save_failed', message: 'Could not create a share link. Please try again.' };
    }

    return { ok: true, data: { url: `/r/${data.id}` } };
  } catch (error) {
    logger.error('SHARE_REC_FAILED', { error: String(error) });
    return { ok: false, code: 'save_failed', message: 'Could not create a share link. Please try again.' };
  }
}
