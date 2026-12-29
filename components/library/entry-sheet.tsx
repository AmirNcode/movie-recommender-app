import Link from 'next/link';
import { Sheet } from '@/components/ui/sheet';
import { RatingButtons } from '@/components/deck/rating-sheet';
import type { LibraryEntry } from '@/types/shelf';
import type { Rating } from '@/types/cards';
export function EntrySheet({
  entry,
  close,
  change,
}: {
  entry: LibraryEntry;
  close: () => void;
  change: (rating: Rating | null) => void;
}) {
  return (
    <Sheet open title={entry.title} onClose={close}>
      <RatingButtons current={entry.rating} onRate={change} />
      <Link
        href={'/movie/' + entry.tmdbId}
        onClick={close}
        className="mt-4 grid min-h-12 place-items-center rounded-button bg-raised"
      >
        Movie details
      </Link>
      <button className="min-h-12 w-full text-muted" onClick={() => change(null)}>
        Remove
      </button>
    </Sheet>
  );
}
