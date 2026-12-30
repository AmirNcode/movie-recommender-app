import Link from 'next/link';
import { logger } from '@/lib/logger';
import { createClient } from '@/lib/supabase/server';
import { loadTaste } from '@/lib/taste';
import { SEEN_NEEDED } from '@/lib/taste-card';
import { TasteCardImage } from './taste-card';

const frame = 'flex min-h-[calc(8.75rem+24px)] items-center gap-4 rounded-card bg-surface p-3';

/** Holds the place of the preview, so that the list below does not jump. */
export function TastePreviewSpace() {
  return <div aria-hidden className={frame} />;
}

/** The way from the library to the taste card. Without it, the library still works. */
export async function TastePreview() {
  const taste = await createClient()
    .then(loadTaste)
    .catch((error: unknown) => {
      logger.warn('TASTE_PREVIEW_FAILED', { error: String(error) });
      return null;
    });
  if (!taste) return null;

  const { card, stats } = taste;
  const favorite = card?.genres[0]?.name.toLowerCase();
  return (
    <Link href="/library/taste" className={frame}>
      {card ? (
        <TasteCardImage card={card} isPreview className="w-25 shrink-0" />
      ) : (
        <span aria-hidden className="grid h-35 w-25 shrink-0 place-items-center rounded-poster border-2 border-dashed border-muted/60 font-title text-5xl text-muted">
          ?
        </span>
      )}
      <span className="flex min-w-0 flex-col gap-2">
        <span className="font-title text-3xl leading-[0.95] text-balance">
          {card ? `${card.trait} ${card.character}` : 'Your taste card'}
        </span>
        <span className="text-[15px] text-muted">
          {card
            ? `${stats.seen} seen${favorite ? `, mostly ${favorite}` : ''}`
            : `Rate ${SEEN_NEEDED - stats.seen} more ${SEEN_NEEDED - stats.seen === 1 ? 'movie' : 'movies'} you have seen to get it.`}
        </span>
        {card && <span className="font-bold">See your taste card</span>}
      </span>
    </Link>
  );
}
