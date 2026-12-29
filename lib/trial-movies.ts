import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { ONBOARDING_TITLES } from './onboarding-titles';
import { CARD_COLUMNS, toMovieCard } from './movie-card';
export async function trialMovies() {
  try {
    const client = createAdminClient();
    if (!client) return [];
    const { data } = await client
      .from('movies_cache')
      .select(CARD_COLUMNS)
      .in(
        'tmdb_movie_id',
        ONBOARDING_TITLES.map((t) => t.tmdbId),
      );
    return ONBOARDING_TITLES.flatMap((t) => {
      const row = data?.find((m) => m.tmdb_movie_id === t.tmdbId);
      return row ? [toMovieCard(row)] : [];
    });
  } catch {
    return [];
  }
}
