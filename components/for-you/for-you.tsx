'use client';
import { category } from '@/lib/ratings';

import Link from 'next/link';
import { Clock3, Sparkles } from 'lucide-react';
import { addDays } from '@/lib/local-date';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActionBar } from '@/components/deck/action-bar';
import { RatingSheet } from '@/components/deck/rating-sheet';
import { PickStrip, STRIP_POSTER } from '@/components/for-you/pick-strip';
import { usePicks } from '@/components/picks-provider';
import { Message } from '@/components/ui/message';
import { Poster } from '@/components/ui/poster';
import { useToast } from '@/components/ui/toast';
import type { Direction } from '@/lib/gesture';
import { metaLine } from '@/lib/movie-meta';
import { moviePath } from '@/lib/routes';
import { cn } from '@/lib/utils';
import type { CardAction, Rating } from '@/types/cards';
import type { DailyPick } from '@/types/picks';

const ALLOWED: ReadonlySet<Direction> = new Set<Direction>(['left', 'up', 'right']);
const LABELS = { left: 'Not for me', up: 'Seen it', right: 'Want to watch' };
/** After a choice, so that a double tap does not also decide on the next pick. */
const LOCK_MS = 300;

const DIRECTIONS: Record<Exclude<CardAction, number>, Direction> = {
  not_interested: 'left',
  want_to_watch: 'right',
  meh: 'up',
  disliked: 'up',
  watched: 'up',
  loved: 'up',
};

export function PicksHeader() {
  const { view } = usePicks();
  const ready = view.status === 'ready';
  const ai = ready && view.picks.length > 0 && view.picks.every((pick) => pick.model);
  return (
    <header className="flex min-h-16 [@media(max-height:700px)]:min-h-12 shrink-0 items-center justify-between gap-2">
      <h1 className="font-title text-3xl leading-none">
        {ai ? 'Your AI picks for today' : ready ? 'Your picks for today' : 'For you'}
      </h1>
      {ready && <Countdown key={view.date} date={view.date} />}
    </header>
  );
}

function Countdown({ date }: { date: string }) {
  const { open } = usePicks();
  // Calendar midnight in the viewer's zone, including 23- and 25-hour days.
  const midnight = new Date(addDays(date, 1) + 'T00:00:00').getTime();
  const [minutes, setMinutes] = useState(() => Math.max(0, Math.ceil((midnight - Date.now()) / 60000)));
  useEffect(() => {
    const tick = () => {
      const left = Math.max(0, Math.ceil((midnight - Date.now()) / 60000));
      setMinutes(left);
      if (!left && document.visibilityState === 'visible') void open();
    };
    const timer = window.setInterval(tick, 15000);
    return () => window.clearInterval(timer);
  }, [midnight, open]);
  return (
    <div className="shrink-0 text-right text-xs text-muted">
      Next picks in
      <p className="flex items-center justify-end gap-1 text-sm font-bold text-ink tabular-nums">
        <Clock3 size={14} aria-hidden /> {Math.floor(minutes / 60)}h {minutes % 60}m
      </p>
    </div>
  );
}

/** The day's five picks, one at a time. */
export function ForYou() {
  const { view, current, select, open } = usePicks();

  useEffect(() => {
    void open();
    // Coming back to the page, perhaps on another day.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void open();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [open]);

  switch (view.status) {
    case 'loading':
      return <PicksPlaceholder text="Loading your picks" isTextHidden />;
    case 'choosing':
      return <PicksPlaceholder text="Choosing five movies for you" />;
    case 'needs_swipes':
      return (
        <Message
          title={`Swipe ${view.remaining} more ${view.remaining === 1 ? 'movie' : 'movies'} to get your picks`}
          actions={[{ label: 'Go to Swipe', href: '/swipe' }]}
        >
          We choose five movies a day from what you like.
        </Message>
      );
    case 'needs_positive':
      return (
        <Message
          title="Mark something you liked or want to watch first"
          actions={[{ label: 'Go to Swipe', href: '/swipe' }]}
        >
          So far we only know what is not for you.
        </Message>
      );
    case 'error':
      return (
        <Message title="Your picks did not load" actions={[{ label: 'Try again', onClick: () => void open() }]}>
          Check your connection, then try again.
        </Message>
      );
    case 'ready':
      return (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          {current ? (
            <Pick key={current.position} pick={current} />
          ) : (
            <div className="min-h-0 flex-1">
              <Message
                title="New picks tomorrow"
                actions={[
                  { label: 'Keep swiping', href: '/swipe' },
                  { label: 'Open Library', href: '/library' },
                ]}
              >
                You have decided on all five. Tap one to change your mind.
              </Message>
            </div>
          )}
          <PickStrip picks={view.picks} current={current} onSelect={select} />
        </div>
      );
  }
}

function Pick({ pick }: { pick: DailyPick }) {
  const { choose } = usePicks();
  const toast = useToast();
  const [isRating, setIsRating] = useState(false);
  const shownAt = useRef(0);
  const meta = metaLine(pick);
  const decided = pick.decision?.action ?? null;

  useEffect(() => {
    shownAt.current = performance.now();
  }, []);

  function save(action: CardAction) {
    const outcome = choose(pick, action);
    if (outcome === 'undone') toast('Undone');
    else if (outcome === 'cannot_undo') toast('You can change this in Library');
    else if (action === 'want_to_watch') toast('Saved to your list');
  }

  function onAction(direction: Direction) {
    if (performance.now() - shownAt.current < LOCK_MS) return;
    if (direction === 'up') setIsRating(true);
    else save(direction === 'left' ? 'not_interested' : 'want_to_watch');
  }

  return (
    <>
      <article className="relative min-h-36 flex-1 overflow-hidden rounded-card bg-surface lg:flex lg:items-center">
        <Poster
          movie={pick}
          sizes="(min-width: 480px) 448px, 100vw"
          priority
          // The title is already below.
          fallback={<p className="hidden p-8 text-xl text-muted lg:block">{pick.synopsis}</p>}
          className="aspect-auto size-full rounded-none lg:w-1/2 lg:shrink-0"
        />
        <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-ground from-55% to-transparent px-5 pt-16 pb-3 lg:static lg:bg-none lg:p-9">
          <h2 className="line-clamp-2 font-title text-4xl lg:text-6xl leading-[0.95] text-balance wrap-anywhere">{pick.title}</h2>
          {meta && <p className="mt-1.5">{meta}</p>}
        </div>
        <Link
          href={moviePath(pick.tmdbId, 'for-you')}
          aria-label={`Details of ${pick.title}`}
          className="absolute inset-0 rounded-card -outline-offset-4"
        />
      </article>
      <section className="shrink-0 rounded-card bg-surface px-4 py-3 [@media(max-height:700px)]:py-2 [@media(max-height:700px)]:text-sm">
        <h3 className="flex items-center gap-2 font-bold">
          <Sparkles size={17} aria-hidden /> Why this movie?
          <span className="ml-auto text-xs font-normal text-muted">{pick.model ? 'Gemini' : 'Local match'}</span>
        </h3>
        <p className="mt-1 text-pretty leading-5 text-muted">{pick.reason}</p>
        {!!pick.influences?.length && (
          <div className="mt-3 flex items-center justify-between gap-3 border-t border-ink/10 pt-2">
            <h4 className="text-sm font-semibold">Based on your taste</h4>
            <div className="flex shrink-0 gap-1.5">
              {pick.influences.map((movie) => (
                <Link key={movie.tmdbId} href={moviePath(movie.tmdbId, 'for-you')} aria-label={'Inspired by ' + movie.title}
                  title={movie.title} className="grid min-h-11 min-w-11 place-items-center rounded-poster">
                  <Poster movie={movie} sizes="40px" className="w-10 [@media(max-height:700px)]:w-8" />
                </Link>
              ))}
            </div>
          </div>
        )}
      </section>
      <p className="sr-only" aria-live="polite">
        {`Pick ${pick.position} of 5: ${pick.title}`}
      </p>
      <ActionBar
        allowed={ALLOWED}
        labels={LABELS}
        chosen={decided && DIRECTIONS[category(decided)]}
        onAction={onAction}
      />
      <RatingSheet
        open={isRating}
        movieTitle={pick.title}
        current={decided && DIRECTIONS[category(decided)] === 'up' ? (decided as Rating) : null}
        onRate={(rating) => {
          setIsRating(false);
          save(rating);
        }}
        onClose={() => setIsRating(false)}
      />
    </>
  );
}

function PicksPlaceholder({ text, isTextHidden = false }: { text: string; isTextHidden?: boolean }): ReactNode {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="grid min-h-0 flex-1 place-items-center rounded-card bg-surface p-6 motion-safe:animate-pulse">
        <p role="status" className={cn('text-center font-title text-3xl text-balance', isTextHidden && 'sr-only')}>
          {text}
        </p>
      </div>
      <div className="h-16" />
      <div aria-hidden className="flex shrink-0 justify-center gap-3">
        {[1, 2, 3, 4, 5].map((position) => (
          <div
            key={position}
            className={cn('aspect-2/3 rounded-poster bg-surface motion-safe:animate-pulse', STRIP_POSTER)}
          />
        ))}
      </div>
    </div>
  );
}
