import type { MovieCard } from '@/types/cards';

export type DeckState = {
  movies: MovieCard[];
  /** Decisions outside Swipe also suppress stale refills, but aren't swipe undo targets. */
  external: ReadonlyMap<number, string>;
  /** Every swipe since the deck was opened, oldest first. */
  history: { movie: MovieCard; opId: string }[];
};

export const emptyDeck: DeckState = { movies: [], history: [], external: new Map() };

/**
 * Adds movies from the server to the end. It can still offer one that was just
 * swiped, so those are left out, and so are the ones in `unsaved`.
 */
export function addMovies(deck: DeckState, more: MovieCard[], unsaved: ReadonlySet<number>): DeckState {
  return { ...deck, movies: [...deck.movies, ...fresh(deck, more, unsaved)] };
}

/** Which of these the deck does not have yet, and nobody has decided on. */
export function fresh(deck: DeckState, more: MovieCard[], unsaved: ReadonlySet<number> = new Set()): MovieCard[] {
  const known = new Set([
    ...unsaved,
    ...deck.external.keys(),
    ...deck.movies.map(idOf),
    ...deck.history.map((entry) => idOf(entry.movie)),
  ]);
  return more.filter((movie) => !known.has(movie.tmdbId) && known.add(movie.tmdbId));
}

export function decide(deck: DeckState, movie: MovieCard, opId: string): DeckState {
  return { ...deck, movies: without(deck.movies, movie), history: [...deck.history, { movie, opId }] };
}

export function changeElsewhere(deck: DeckState, movie: MovieCard, opId: string | null): DeckState {
  const external = new Map(deck.external);
  if (opId) external.set(movie.tmdbId, opId);
  else external.delete(movie.tmdbId);
  return {
    external,
    movies: without(deck.movies, movie),
    history: deck.history.filter((entry) => entry.movie.tmdbId !== movie.tmdbId),
  };
}

/** Puts the last movie back on top, and says which swipe to reverse. */
export function undoLast(deck: DeckState): { deck: DeckState; opId: string } | null {
  const last = deck.history.at(-1);
  if (!last) return null;
  return {
    deck: { ...deck, movies: [last.movie, ...without(deck.movies, last.movie)], history: deck.history.slice(0, -1) },
    opId: last.opId,
  };
}

/** Forgets a swipe that was reversed on another screen, so its movie can come up again. */
export function dropSwipe(deck: DeckState, opId: string): DeckState {
  return {
    ...deck,
    external: new Map([...deck.external].filter(([, id]) => id !== opId)),
    history: deck.history.filter((entry) => entry.opId !== opId),
  };
}

function idOf(movie: MovieCard): number {
  return movie.tmdbId;
}

function without(movies: MovieCard[], { tmdbId }: MovieCard): MovieCard[] {
  return movies.filter((movie) => movie.tmdbId !== tmdbId);
}
