'use client';

import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { use, useEffect, useState } from 'react';
import { Deck } from '@/components/deck/deck';
import { useDeck } from '@/components/deck-provider';
import { FilterSheet } from '@/components/filter-sheet';
import { useToast } from '@/components/ui/toast';
import type { Direction } from '@/lib/gesture';
import type { MovieCard, Rating } from '@/types/cards';

const ALLOWED: ReadonlySet<Direction> = new Set<Direction>(['left', 'up', 'right']);
const LABELS = { left: 'Not for me', up: 'Seen it', right: 'Want to watch' };

export type SwipeStart = { movies: MovieCard[] | null; genres: number[] };

/** The deck. `initial` is only read when the deck is not already open. */
export function SwipeScreen({ initial }: { initial: Promise<SwipeStart> }) {
  const deck = useDeck();
  const router = useRouter();
  const toast = useToast();
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  const { start, setGenres } = deck;
  const first = deck.status === 'idle' ? use(initial) : null;
  useEffect(() => {
    if (!first) return;
    setGenres(first.genres);
    start(first.movies);
  }, [first, setGenres, start]);

  const movies = first?.movies ?? deck.movies;
  const genres = deck.genres ?? first?.genres ?? [];

  function onAction(movie: MovieCard, direction: Direction, rating?: Rating) {
    if (direction === 'left') deck.act(movie, 'not_interested');
    else if (direction === 'up' && rating) deck.act(movie, rating);
    else if (direction === 'right') {
      deck.act(movie, 'want_to_watch');
      toast('Saved to your list');
    }
  }

  function undo() {
    deck.undo();
    toast('Undone');
  }

  function onGenresSaved(saved: number[]) {
    setGenres(saved);
    setIsFilterOpen(false);
    void deck.reload();
  }

  return (
    <SwipeFrame
      actions={
        <>
          <HeaderButton label="Undo" isDisabled={!deck.canUndo} onClick={undo}>
            <RotateCcw aria-hidden size={22} />
          </HeaderButton>
          <HeaderButton
            label={genres.length > 0 ? `Filter, ${genres.length} on` : 'Filter'}
            onClick={() => setIsFilterOpen(true)}
          >
            <SlidersHorizontal aria-hidden size={22} />
            {genres.length > 0 && <span aria-hidden>{genres.length}</span>}
          </HeaderButton>
        </>
      }
    >
      {deck.status === 'loading' ? (
        <DeckPlaceholder />
      ) : (
        <Deck
          movies={movies}
          allowed={ALLOWED}
          labels={LABELS}
          onAction={onAction}
          onUndo={undo}
          canUndo={deck.canUndo}
          onOpen={(movie) => router.push(`/movie/${movie.tmdbId}`)}
          empty={
            deck.status === 'error' || first?.movies === null ? (
              <Message title="Movies did not load" action="Try again" onAction={() => void deck.reload()}>
                Check your connection. Your swipes are safe.
              </Message>
            ) : genres.length > 0 ? (
              <Message title="No more in these genres" action="Change genres" onAction={() => setIsFilterOpen(true)}>
                You have seen every movie we have in the ones you picked.
              </Message>
            ) : (
              <Message title="That is all for now" action="Try again" onAction={() => void deck.reload()}>
                We add new movies often.
              </Message>
            )
          }
        />
      )}
      <FilterSheet open={isFilterOpen} onClose={() => setIsFilterOpen(false)} genres={genres} onSaved={onGenresSaved} />
    </SwipeFrame>
  );
}

/** What shows while the first movies load. */
export function SwipeLoading() {
  return (
    <SwipeFrame>
      <DeckPlaceholder />
    </SwipeFrame>
  );
}

/** Exactly one screen high, so that the card, the buttons and the tabs always fit. */
function SwipeFrame({ actions, children }: { actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="overflow-x-clip">
      <div className="mx-auto flex h-[calc(100dvh-var(--tabs-height))] max-w-md flex-col px-4 pt-[env(safe-area-inset-top)] pb-3">
        <header className="flex h-14 shrink-0 items-center justify-between">
          <h1 className="font-title text-3xl">Filmmoo</h1>
          <div className="-mr-2 flex">{actions}</div>
        </header>
        {children}
      </div>
    </main>
  );
}

function DeckPlaceholder() {
  return (
    <div role="status" className="flex min-h-0 flex-1 flex-col gap-3">
      <span className="sr-only">Loading movies</span>
      <div className="flex-1 rounded-card bg-surface motion-safe:animate-pulse" />
      <div className="h-16" />
    </div>
  );
}

function HeaderButton({
  label,
  isDisabled = false,
  onClick,
  children,
}: {
  label: string;
  isDisabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={isDisabled}
      onClick={onClick}
      className="flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-button px-2 font-semibold disabled:text-muted/50"
    >
      {children}
    </button>
  );
}

function Message({
  title,
  action,
  onAction,
  children,
}: {
  title: string;
  action: string;
  onAction: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-4 text-center">
      <h2 className="font-title text-4xl text-balance">{title}</h2>
      <p className="mt-2 max-w-prose text-muted">{children}</p>
      <button type="button" onClick={onAction} className="mt-6 min-h-13 rounded-button bg-ink px-6 font-semibold text-ground">
        {action}
      </button>
    </div>
  );
}
