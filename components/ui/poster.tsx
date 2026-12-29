'use client';

import Image from 'next/image';
import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import type { MovieCard } from '@/types/cards';

/** A movie's poster, or its title on a plain card when there is none to show. */
export function Poster({
  movie,
  sizes,
  priority = false,
  eager = false,
  fallback,
  className,
}: {
  movie: Pick<MovieCard, 'title' | 'posterUrl'>;
  /** How wide it is on screen, for picking the right image size. */
  sizes: string;
  /** For the poster people see first. */
  priority?: boolean;
  /** For posters that are about to be seen, but are not on screen yet. */
  eager?: boolean;
  /** Shown when there is no poster, in place of the title. */
  fallback?: ReactNode;
  className?: string;
}) {
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const url = movie.posterUrl;
  // next/image throws for any other host.
  const isUsable = url !== null && url !== brokenUrl && url.startsWith('https://image.tmdb.org/t/p/');

  return (
    <div className={cn('@container relative aspect-2/3 overflow-hidden rounded-poster bg-surface', className)}>
      {isUsable ? (
        <Image
          src={url}
          alt={`Poster of ${movie.title}`}
          fill
          sizes={sizes}
          preload={priority}
          loading={eager && !priority ? 'eager' : undefined}
          fetchPriority={priority ? 'high' : undefined}
          draggable={false}
          onError={() => setBrokenUrl(url)}
          className="object-cover"
        />
      ) : (
        (fallback ?? (
          <p className="grid size-full place-items-center p-[8cqi] text-center font-title text-[17cqi] leading-[0.95] text-balance wrap-anywhere">
            {movie.title}
          </p>
        ))
      )}
    </div>
  );
}
