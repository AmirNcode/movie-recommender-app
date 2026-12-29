import { Poster } from './poster';
import type { LibraryEntry } from '@/types/shelf';
const labels = { liked: 'Liked', watched: 'Liked', disliked: 'Disliked', loved: 'Loved' };
export function PosterGrid({ items, select }: { items: LibraryEntry[]; select: (item: LibraryEntry) => void }) {
  return (
    <ul className="grid grid-cols-3 gap-3 lg:grid-cols-[repeat(auto-fill,minmax(155px,1fr))]">
      {items.map((item) => {
        const badge = item.rating && labels[item.rating];
        return (
          <li key={item.tmdbId}>
            <button
              className="relative block w-full rounded-poster"
              aria-label={item.title + (badge ? ', ' + badge : '')}
              onClick={() => select(item)}
            >
              <Poster movie={item} sizes="(min-width:768px) 180px, 33vw" />
              {badge && (
                <span
                  className={
                    'absolute bottom-2 left-2 rounded-full px-2 py-1 text-sm font-bold ' +
                    (item.rating === 'loved' ? 'bg-red' : 'bg-ground')
                  }
                >
                  {badge}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
