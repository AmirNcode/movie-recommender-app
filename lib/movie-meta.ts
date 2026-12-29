import type { MovieCard } from '@/types/cards';

/** "1995, Michael Mann", leaving out what is not known. */
export function metaLine({ year, director, mpaRating }: Pick<MovieCard, 'year' | 'director' | 'mpaRating'>): string {
  return [mpaRating, [year, director].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
}
