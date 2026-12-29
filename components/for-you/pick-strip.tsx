'use client';

import { Bookmark, Heart, ThumbsDown, ThumbsUp, X, type LucideIcon } from 'lucide-react';
import { Poster } from '@/components/ui/poster';
import { cn } from '@/lib/utils';
import type { CardAction } from '@/types/cards';
import type { DailyPick } from '@/types/picks';

const MARKS: Record<CardAction, { label: string; Icon: LucideIcon }> = {
  want_to_watch: { label: 'on your list', Icon: Bookmark },
  not_interested: { label: 'not for you', Icon: X },
  disliked: { label: 'seen, disliked', Icon: ThumbsDown },
  watched: { label: 'seen, liked', Icon: ThumbsUp },
  loved: { label: 'seen, loved', Icon: Heart },
};

export const STRIP_POSTER = 'w-13 [@media(min-height:740px)]:w-16';

/** The day's five posters, each with a mark for what was decided. */
export function PickStrip({
  picks,
  current,
  onSelect,
}: {
  picks: DailyPick[];
  current: DailyPick | null;
  onSelect: (position: number) => void;
}) {
  return (
    <ul aria-label="Today's five" className="flex shrink-0 justify-center gap-3">
      {picks.map((pick) => {
        const mark = pick.decision && MARKS[pick.decision.action];
        const isCurrent = pick.position === current?.position;
        return (
          <li key={pick.position}>
            <button
              type="button"
              aria-label={mark ? `${pick.title}, ${mark.label}` : pick.title}
              aria-current={isCurrent || undefined}
              onClick={() => onSelect(pick.position)}
              className={cn(
                'relative block rounded-poster',
                STRIP_POSTER,
                isCurrent && 'outline-2 outline-offset-2 outline-ink'
              )}
            >
              <Poster movie={pick} sizes="64px" eager className={cn(mark && !isCurrent && 'opacity-60')} />
              {mark && (
                <span
                  className={cn(
                    'absolute -right-1.5 -bottom-1.5 grid size-6 place-items-center rounded-full',
                    pick.decision?.action === 'want_to_watch' || pick.decision?.action === 'loved'
                      ? 'bg-red text-ink'
                      : 'bg-ink text-ground'
                  )}
                >
                  <mark.Icon aria-hidden size={14} strokeWidth={2.5} />
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
