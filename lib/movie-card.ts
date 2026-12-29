import type { MovieCard } from '@/types/cards';
import type { Database } from '@/types/supabase';

type CacheRow = Database['public']['Tables']['movies_cache']['Row'];

export const CARD_COLUMNS = 'tmdb_movie_id, title, year, director, genre, synopsis, poster_url, mpa_rating';

/** A stored movie as a card. Missing details become null, never placeholder text. */
export function toMovieCard(
  row: Pick<CacheRow, 'tmdb_movie_id' | 'title' | 'year' | 'director' | 'genre' | 'synopsis' | 'poster_url'> & { mpa_rating?: string | null }
): MovieCard {
  return {
    tmdbId: row.tmdb_movie_id,
    title: row.title,
    mpaRating: row.mpa_rating ?? null,
    year: row.year || null,
    director: row.director && row.director !== 'Unknown Director' ? row.director : null,
    genre: row.genre && row.genre !== 'Unknown Genre' ? row.genre : null,
    synopsis: row.synopsis ?? '',
    posterUrl: row.poster_url,
  };
}

/** Whether it can be a TMDB id: a whole number that fits our column. */
export function isMovieId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2_147_483_647;
}
