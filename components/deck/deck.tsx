'use client';

import {
  AnimatePresence,
  motion,
  useIsPresent,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
  type PanInfo,
} from 'motion/react';
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { ActionBar, type ActionLabels } from '@/components/deck/action-bar';
import { RatingSheet } from '@/components/deck/rating-sheet';
import { Poster } from '@/components/ui/poster';
import { COMMIT_PX, dragDirection, resolveSwipe, type Direction } from '@/lib/gesture';
import { metaLine } from '@/lib/movie-meta';
import { cn } from '@/lib/utils';
import type { MovieCard, Rating } from '@/types/cards';

/** The one on top and three below it, so their posters are ready in time. */
const STACK = 4;
/** After a choice, so that a double tap does not also decide on the next movie. */
const LOCK_MS = 300;
const KEYS: Record<string, Direction> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up' };

/**
 * Movies to decide on, one at a time, by dragging, by button or by arrow key.
 * It does not save anything: `onAction` must take the movie out of `movies`.
 * Up always asks for a rating first.
 */
export function Deck({
  movies,
  allowed,
  labels,
  onAction,
  onUndo,
  canUndo = false,
  onOpen,
  empty,
}: {
  movies: MovieCard[];
  allowed: ReadonlySet<Direction>;
  labels: ActionLabels;
  onAction: (movie: MovieCard, direction: Direction, rating?: Rating) => void;
  onUndo?: () => void;
  canUndo?: boolean;
  onOpen?: (movie: MovieCard) => void;
  empty: ReactNode;
}) {
  const [leaving, setLeaving] = useState<Direction>('right');
  const [toRate, setToRate] = useState<MovieCard | null>(null);
  const lockedUntil = useRef(0);
  const top = movies[0];

  function finish(movie: MovieCard, direction: Direction, rating?: Rating) {
    lockedUntil.current = performance.now() + LOCK_MS;
    setLeaving(direction);
    navigator.vibrate?.(10);
    onAction(movie, direction, rating);
  }

  function choose(direction: Direction) {
    if (!top || !allowed.has(direction) || performance.now() < lockedUntil.current) return;
    if (direction === 'up') setToRate(top);
    else finish(top, direction);
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    if (document.querySelector('dialog[open]')) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]')) return;

    const direction = KEYS[event.key];
    if (direction && allowed.has(direction)) {
      event.preventDefault();
      choose(direction);
    } else if (event.key.toLowerCase() === 'u' && canUndo) {
      onUndo?.();
    }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="relative isolate min-h-0 flex-1">
        {!top && empty}
        <AnimatePresence initial={false} custom={leaving}>
          {movies.slice(0, STACK).map((movie, index) => (
            <Card
              key={movie.tmdbId}
              movie={movie}
              index={index}
              allowed={allowed}
              labels={labels}
              onSwipe={choose}
              onOpen={onOpen}
            />
          ))}
        </AnimatePresence>
      </div>
      <p className="sr-only" aria-live="polite">
        {top?.title}
      </p>
      {top && <ActionBar allowed={allowed} labels={labels} onAction={choose} />}
      {allowed.has('up') && (
        <RatingSheet
          open={toRate !== null}
          movieTitle={toRate?.title ?? ''}
          onRate={(rating) => {
            if (!toRate) return;
            setToRate(null);
            finish(toRate, 'up', rating);
          }}
          onClose={() => setToRate(null)}
        />
      )}
    </div>
  );
}

function Card({
  movie,
  index,
  allowed,
  labels,
  onSwipe,
  onOpen,
}: {
  movie: MovieCard;
  index: number;
  allowed: ReadonlySet<Direction>;
  labels: ActionLabels;
  onSwipe: (direction: Direction) => void;
  onOpen?: (movie: MovieCard) => void;
}) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-200, 200], [-8, 8]);
  const flood = useTransform(() => Math.min(1, Math.max(Math.abs(x.get()), -y.get()) / COMMIT_PX) * 0.85);
  const [heading, setHeading] = useState<Direction | null>(null);
  const wasDragged = useRef(false);
  const isTop = useIsPresent() && index === 0;
  const duration = useReducedMotion() ? 0 : 0.22;
  const meta = metaLine(movie);

  const follow = () => setHeading(dragDirection(x.get(), y.get(), allowed));
  useMotionValueEvent(x, 'change', follow);
  useMotionValueEvent(y, 'change', follow);

  function onDragEnd(_: unknown, { offset, velocity }: PanInfo) {
    const direction = resolveSwipe({ dx: offset.x, dy: offset.y, vx: velocity.x, vy: velocity.y }, allowed);
    if (direction) onSwipe(direction);
  }

  return (
    <motion.article
      inert={!isTop}
      className={cn(
        'absolute inset-0 overflow-hidden rounded-card bg-surface select-none [-webkit-touch-callout:none]',
        isTop && 'cursor-grab touch-none active:cursor-grabbing'
      )}
      style={{ x, y, rotate, zIndex: STACK - index }}
      drag={isTop}
      // A drag that decides nothing always springs back, and down barely moves.
      dragSnapToOrigin
      dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
      dragElastic={{ left: 1, right: 1, top: allowed.has('up') ? 1 : 0.1, bottom: 0.1 }}
      onPointerDownCapture={() => {
        wasDragged.current = false;
      }}
      onDragStart={() => {
        wasDragged.current = true;
      }}
      onDragEnd={onDragEnd}
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: index === 0 ? 1 : 0.95 }}
      exit="leave"
      variants={{
        leave: (direction: Direction) => ({
          ...(direction === 'up' ? { y: -600 } : { x: direction === 'right' ? 500 : -500 }),
          opacity: 0,
          zIndex: STACK + 1,
          transition: { duration, ease: 'easeOut', zIndex: { duration: 0 } },
        }),
      }}
      transition={{ duration }}
    >
      <Poster
        movie={movie}
        sizes="(min-width: 480px) 448px, 100vw"
        priority={index === 0}
        eager
        fallback={<p className="line-clamp-6 p-6 text-lg text-muted">{movie.synopsis}</p>}
        className="aspect-auto size-full rounded-none"
      />
      <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-ground from-20% to-transparent px-5 pt-24 pb-5">
        <h2 className="line-clamp-3 font-title text-5xl leading-[0.95] text-balance wrap-anywhere">{movie.title}</h2>
        {meta && <p className="mt-2 text-lg">{meta}</p>}
      </div>
      <motion.div
        aria-hidden
        style={{ opacity: flood }}
        className={cn(
          // The words stand on the side that is still on screen.
          'pointer-events-none absolute inset-0 flex items-center p-6 font-title text-6xl leading-none',
          heading === 'right' && 'justify-start bg-red text-left',
          heading === 'left' && 'justify-end bg-ground text-right',
          heading === 'up' && 'justify-center bg-ground text-center',
          !heading && 'invisible'
        )}
      >
        <span className="max-w-[60%]">{heading && labels[heading]}</span>
      </motion.div>
      {onOpen && (
        <button
          type="button"
          aria-label={`Details of ${movie.title}`}
          onClick={() => {
            if (!wasDragged.current) onOpen(movie);
          }}
          className="absolute inset-0 cursor-[inherit] rounded-card -outline-offset-4"
        />
      )}
    </motion.article>
  );
}
