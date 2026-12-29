import type { MovieCard } from '@/types/cards';

/** "1995, Michael Mann", leaving out what is not known. */
export function metaLine({ year, director }: Pick<MovieCard, 'year' | 'director'>): string {
  return [year, director].filter(Boolean).join(', ');
}
