import type { MovieCard } from '@/types/cards';

export type DeckState = {
  movies: MovieCard[];
  /** Every swipe since the deck was opened, oldest first. */
  history: { movie: MovieCard; opId: string }[];
};

export const emptyDeck: DeckState = { movies: [], history: [] };

/**
 * Adds movies from the server to the end. It can still offer one that was just
 * swiped, so those are left out, and so are the ones in `unsaved`.
 */
export function addMovies(deck: DeckState, more: MovieCard[], unsaved: ReadonlySet<number>): DeckState {
  const known = new Set([...unsaved, ...deck.movies.map(idOf), ...deck.history.map((entry) => idOf(entry.movie))]);
  const added = more.filter((movie) => !known.has(movie.tmdbId) && known.add(movie.tmdbId));
  return { ...deck, movies: [...deck.movies, ...added] };
}

export function decide(deck: DeckState, movie: MovieCard, opId: string): DeckState {
  return { movies: without(deck.movies, movie), history: [...deck.history, { movie, opId }] };
}

/** Puts the last movie back on top, and says which swipe to reverse. */
export function undoLast(deck: DeckState): { deck: DeckState; opId: string } | null {
  const last = deck.history.at(-1);
  if (!last) return null;
  return {
    deck: { movies: [last.movie, ...without(deck.movies, last.movie)], history: deck.history.slice(0, -1) },
    opId: last.opId,
  };
}

/** Forgets a swipe that was reversed on another screen, so its movie can come up again. */
export function dropSwipe(deck: DeckState, opId: string): DeckState {
  return { ...deck, history: deck.history.filter((entry) => entry.opId !== opId) };
}

function idOf(movie: MovieCard): number {
  return movie.tmdbId;
}

function without(movies: MovieCard[], { tmdbId }: MovieCard): MovieCard[] {
  return movies.filter((movie) => movie.tmdbId !== tmdbId);
}
