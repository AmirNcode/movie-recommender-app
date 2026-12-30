import Link from 'next/link';
import { Sheet } from '@/components/ui/sheet';
import { RatingSlider } from '@/components/deck/rating-sheet';
import { moviePath } from '@/lib/routes';
import type { LibraryEntry, LibraryList } from '@/types/shelf';
import type { Rating } from '@/types/cards';
export function EntrySheet({
  entry,
  list,
  close,
  change,
}: {
  entry: LibraryEntry;
  list: LibraryList;
  close: () => void;
  change: (rating: Rating | null) => void;
}) {
  return (
    <Sheet open title={entry.title} onClose={close}>
      <RatingSlider current={entry.rating} onRate={change} />
      <Link
        href={moviePath(entry.tmdbId, 'library', list)}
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
