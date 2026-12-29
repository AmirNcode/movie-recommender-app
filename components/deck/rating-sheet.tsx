'use client';

import { useState } from 'react';
import { Sheet } from '@/components/ui/sheet';
import { isScore, labels, verdict } from '@/lib/ratings';
import type { Rating, Score } from '@/types/cards';

const reactions: Record<Score, string> = {
  1: '😖', 1.5: '🙁', 2: '😑', 2.5: '😐', 3: '🙂', 3.5: '😊', 4: '😄', 4.5: '😍', 5: '🤩',
};

export function RatingSheet({
  open,
  movieTitle,
  current = null,
  onRate,
  onClose,
}: {
  open: boolean;
  movieTitle: string;
  /** The rating it has now, if any. */
  current?: Rating | null;
  onRate: (rating: Rating) => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="How was it?">
      <p className="text-muted">{movieTitle}</p>
      <RatingSlider key={String(open)} current={current} onRate={onRate} />
      <button
        type="button"
        onClick={onClose}
        className="mt-2 min-h-12 w-full rounded-button font-semibold text-muted hover:text-ink"
      >
        Cancel
      </button>
    </Sheet>
  );
}

export function RatingSlider({ current, onRate }: { current: Rating | null; onRate: (rating: Rating) => void }) {
  const [score, setScore] = useState<Score>(
    current === null ? 3 : isScore(current) ? current : ({ disliked: 1, meh: 2, watched: 3, loved: 5 } as const)[current]
  );
  const label = labels[verdict(score)];
  return (
    <div className="mt-4">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2">
          <span key={score} aria-hidden="true" className="text-3xl leading-none motion-safe:animate-reaction">
            {reactions[score]}
          </span>
          <span className="font-title text-3xl">{label}</span>
        </span>
        <span className="text-xl font-bold tabular-nums">{score.toFixed(1)} <span className="text-muted">/ 5</span></span>
      </div>
      <input
        type="range"
        aria-label="Your rating"
        aria-valuetext={score + ' out of 5, ' + label}
        min={1}
        max={5}
        step={0.5}
        value={score}
        onChange={(event) => {
          const value = event.currentTarget.valueAsNumber;
          if (isScore(value)) setScore(value);
        }}
        className="h-12 w-full cursor-pointer accent-red"
      />
      <div aria-hidden className="-mt-2 flex justify-between px-1 text-sm text-muted">
        {[1, 2, 3, 4, 5].map((n) => <span key={n}>{n}</span>)}
      </div>
      <p className="mt-2 text-sm text-muted">
        {({
          disliked: 'Not for me.',
          meh: 'Fine in the background. Probably wouldn’t watch again.',
          watched: 'I enjoyed it.',
          loved: 'One of my favorites.',
        })[verdict(score)]}
      </p>
      <button type="button" onClick={() => onRate(score)} className="mt-4 min-h-13 w-full rounded-button bg-red font-bold">
        Save rating
      </button>
    </div>
  );
}
