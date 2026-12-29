import type { MovieCard, Rating } from '@/types/cards';

export type LibraryList = 'want' | 'seen' | 'loved';

export type LibraryEntry = MovieCard & {
  rating: Rating | null;
  /** When it was saved or rated, exactly as the database wrote it. */
  sortAt: string;
};

export type LibraryPage = {
  items: LibraryEntry[];
  /** Pass back to get the next page; null on the last one. */
  next: { at: string; id: number } | null;
  /** Totals for each list. A search does not change them. */
  counts: Record<LibraryList, number>;
};
