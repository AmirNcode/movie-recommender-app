'use client';

import { Heart, ThumbsDown, ThumbsUp, type LucideIcon } from 'lucide-react';
import { Sheet } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import type { Rating } from '@/types/cards';

const RATINGS: { rating: Rating; label: string; Icon: LucideIcon }[] = [
  { rating: 'disliked', label: 'Disliked', Icon: ThumbsDown },
  { rating: 'watched', label: 'Liked', Icon: ThumbsUp },
  { rating: 'loved', label: 'Loved', Icon: Heart },
];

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
      <RatingButtons current={current} onRate={onRate} />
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

export function RatingButtons({ current, onRate }: { current: Rating | null; onRate: (rating: Rating) => void }) {
  return (
    <div className="mt-4 flex gap-2">
      {RATINGS.map(({ rating, label, Icon }) => (
        <button
          key={rating}
          type="button"
          aria-pressed={current ? current === rating : undefined}
          onClick={() => onRate(rating)}
          className={cn(
            'flex h-20 flex-1 touch-manipulation flex-col items-center justify-center gap-1.5 rounded-button font-semibold',
            rating === 'loved' ? 'bg-red' : 'bg-raised',
            current === rating && 'ring-2 ring-ink',
          )}
        >
          <Icon aria-hidden size={26} strokeWidth={2} />
          {label}
        </button>
      ))}
    </div>
  );
}
