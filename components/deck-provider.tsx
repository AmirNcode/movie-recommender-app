'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useOutbox } from '@/components/outbox-provider';
import {
  addMovies,
  changeElsewhere,
  decide,
  dropSwipe,
  emptyDeck,
  fresh,
  undoLast,
  type DeckState,
} from '@/lib/deck-state';
import type { CardAction, MovieCard } from '@/types/cards';

/** Asks for more when this few are left. */
const LOW = 5;
const LOAD_TIMEOUT_MS = 30_000;

type DeckValue = {
  movies: MovieCard[];
  /** `idle` until the first movies are handed over; `empty` when there are none left. */
  status: 'idle' | 'ready' | 'loading' | 'empty' | 'error';
  /** Hands over the movies that came with the page. Null when they failed to load. */
  start: (movies: MovieCard[] | null) => void;
  /** Saves a swipe and takes the movie off the deck, wherever it was chosen. */
  act: (movie: MovieCard, action: CardAction, source?: 'swipe') => string;
  forget: (movie: MovieCard) => void;
  /** Leaves out movies that were decided on, also when the server does not know it yet. */
  fresh: (movies: MovieCard[]) => MovieCard[];
  undo: () => void;
  /** Reverses one swipe, whichever it was, without putting its movie back on top. */
  undoOne: (opId: string) => void;
  canUndo: boolean;
  /** Starts over with new movies, after the filter changed or loading failed. */
  reload: () => Promise<void>;
  /** The genre filter, once known. */
  ratings: string[];
  setRatings: (ratings: string[]) => void;
  genres: number[] | null;
  setGenres: (genres: number[]) => void;
};

const DeckContext = createContext<DeckValue | null>(null);

export function useDeck(): DeckValue {
  const value = useContext(DeckContext);
  if (!value) throw new Error('useDeck needs a DeckProvider above it');
  return value;
}

/** Holds the deck above the screens, so that coming back shows the same card. */
export function DeckProvider({ children }: { children: ReactNode }) {
  const { act: save, forget: forgetSaved, undo: reverse, flush, pendingMovieIds, state } = useOutbox();
  const [deck, setDeck] = useState<DeckState>(emptyDeck);
  const [ratings, setRatings] = useState<string[]>([]);
  const [genres, setGenres] = useState<number[] | null>(null);
  const [load, setLoad] = useState<'idle' | 'running' | 'done' | 'failed'>('idle');
  // What the latest event left, for events that follow before the next render.
  const latest = useRef(deck);
  const request = useRef({ id: 0, isRunning: false });
  /** Other screens save swipes too, and should not load a deck nobody has opened. */
  const isOpen = useRef(false);

  const update = useCallback((next: DeckState) => {
    latest.current = next;
    setDeck(next);
  }, []);

  const fetchMore = useCallback(async () => {
    const id = request.current.id + 1;
    request.current = { id, isRunning: true };
    setLoad('running');
    let outcome: 'done' | 'failed' = 'done';
    try {
      // The server fills the deck with movies it has no swipe for.
      if (pendingMovieIds().size > 0) await flush();
      const response = await fetch('/api/deck', { signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`Deck answered ${response.status}`);
      const { movies } = (await response.json()) as { movies: MovieCard[] };
      if (id === request.current.id) update(addMovies(latest.current, movies, pendingMovieIds()));
    } catch {
      outcome = 'failed';
    }
    if (id !== request.current.id) return;
    request.current.isRunning = false;
    setLoad(outcome);
  }, [flush, pendingMovieIds, update]);

  const fetchIfLow = useCallback(() => {
    if (latest.current.movies.length <= LOW && !request.current.isRunning) void fetchMore();
  }, [fetchMore]);

  const start = useCallback(
    (movies: MovieCard[] | null) => {
      setLoad((current) => (current === 'idle' ? (movies ? 'done' : 'failed') : current));
      isOpen.current = true;
      if (!movies) return;
      update(addMovies(latest.current, movies, pendingMovieIds()));
      fetchIfLow();
    },
    [fetchIfLow, pendingMovieIds, update]
  );

  const act = useCallback(
    (movie: MovieCard, action: CardAction, source?: 'swipe') => {
      const opId = save(movie.tmdbId, action);
      update(source === 'swipe' ? decide(latest.current, movie, opId) : changeElsewhere(latest.current, movie, opId));
      if (isOpen.current) fetchIfLow();
      return opId;
    },
    [fetchIfLow, save, update]
  );

  const forget = useCallback(
    (movie: MovieCard) => {
      forgetSaved(movie.tmdbId);
      update(changeElsewhere(latest.current, movie, null));
    },
    [forgetSaved, update]
  );

  const undo = useCallback(() => {
    const undone = undoLast(latest.current);
    if (!undone) return;
    reverse(undone.opId);
    update(undone.deck);
  }, [reverse, update]);

  const undoOne = useCallback(
    (opId: string) => {
      reverse(opId);
      update(dropSwipe(latest.current, opId));
    },
    [reverse, update]
  );

  const reload = useCallback(() => {
    update({ ...latest.current, movies: [], history: [] });
    return fetchMore();
  }, [fetchMore, update]);

  // Not read from storage before this says so: the server's page cannot know it.
  const hasUnsaved = state.waiting > 0;
  const value = useMemo<DeckValue>(() => {
    const whenEmpty = { idle: 'idle', running: 'loading', done: 'empty', failed: 'error' } as const;
    return {
      movies: deck.movies,
      status: deck.movies.length > 0 ? 'ready' : whenEmpty[load],
      start,
      act,
      forget,
      fresh: (movies) => fresh(deck, movies, hasUnsaved ? pendingMovieIds() : undefined),
      undo,
      undoOne,
      canUndo: deck.history.length > 0,
      reload,
      genres,
      setGenres,
      ratings,
      setRatings,
    };
  }, [act, forget, deck, genres, hasUnsaved, pendingMovieIds, ratings, load, reload, start, undo, undoOne]);

  return <DeckContext.Provider value={value}>{children}</DeckContext.Provider>;
}
