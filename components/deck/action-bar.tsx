'use client';

import { Bookmark, Eye, X, type LucideIcon } from 'lucide-react';
import type { Direction } from '@/lib/gesture';
import { cn } from '@/lib/utils';

export type ActionLabels = Partial<Record<Direction, string>>;

const BUTTONS: { direction: Direction; Icon: LucideIcon }[] = [
  { direction: 'left', Icon: X },
  { direction: 'up', Icon: Eye },
  { direction: 'right', Icon: Bookmark },
];

/** A button for every swipe. */
export function ActionBar({
  allowed,
  labels,
  chosen = null,
  onAction,
}: {
  allowed: ReadonlySet<Direction>;
  labels: ActionLabels;
  /** The one already chosen, where that can be seen and reversed. */
  chosen?: Direction | null;
  onAction: (direction: Direction) => void;
}) {
  return (
    <div className="flex gap-2">
      {BUTTONS.filter(({ direction }) => allowed.has(direction)).map(({ direction, Icon }) => (
        <button
          key={direction}
          type="button"
          aria-pressed={chosen ? chosen === direction : undefined}
          onClick={() => onAction(direction)}
          className={cn(
            'flex h-16 min-w-0 touch-manipulation flex-col items-center justify-center gap-1 rounded-button text-sm font-semibold transition-transform active:scale-[0.97] motion-reduce:transition-none',
            direction === 'right' ? 'flex-[1.6] bg-red' : 'flex-1 bg-surface hover:bg-raised',
            chosen === direction && 'ring-2 ring-ink'
          )}
        >
          <Icon aria-hidden size={24} strokeWidth={2} />
          {labels[direction]}
        </button>
      ))}
    </div>
  );
}
