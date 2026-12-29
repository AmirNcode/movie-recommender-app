'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { shareRecommendation } from '@/actions/movies';
import { useDeck } from '@/components/deck-provider';
import { ActionBar } from '@/components/deck/action-bar';
import { RatingSheet } from '@/components/deck/rating-sheet';
import { Poster } from '@/components/ui/poster';
import { useToast } from '@/components/ui/toast';
import type { MovieDetails } from '@/lib/movie-details';
import type { CardAction } from '@/types/cards';
import { ratingLabel } from '@/lib/ratings';
import { metaLine } from '@/lib/movie-meta';
import { Trailer } from './trailer';
import { Providers } from './providers';

export function Details({ movie }: { movie: MovieDetails }) {
  const router = useRouter(),
    toast = useToast();
  const { act } = useDeck();
  const [rating, rate] = useState(movie.rating);
  const [choice, set] = useState(movie.onList ? 'want_to_watch' : movie.decision?.action);
  const [open, show] = useState(false);
  function choose(action: CardAction) {
    show(false);
    if (action === choice) return;
    act(movie, action);
    set(action);
    if (action !== 'want_to_watch' && action !== 'not_interested') rate(action);
    toast(action === 'want_to_watch' ? 'Saved to your list' : 'Choice saved');
  }
  async function share() {
    try {
      const result = await shareRecommendation({ tmdbId: movie.tmdbId });
      if (!result.ok) return toast(result.message);
      const url = location.origin + result.data.url;
      if (navigator.share) await navigator.share({ title: movie.title, url });
      else {
        await navigator.clipboard.writeText(url);
        toast('Link copied');
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) toast('Could not share this movie');
    }
  }
  return (
    <main className="mx-auto w-full max-w-xl space-y-5 px-4 py-6">
      <header className="flex justify-between">
        <button
          className="min-h-11 px-3"
          onClick={() => (history.length > 1 ? router.back() : router.replace('/swipe'))}
        >
          ← Back
        </button>
        {movie.reason && (
          <button className="min-h-11 rounded-button bg-surface px-5" onClick={share}>
            Share
          </button>
        )}
      </header>
      <div className="flex items-center gap-4">
        <Poster movie={movie} sizes="160px" priority className="w-1/3 shrink-0" />
        <div>
          <h1 className="font-title text-4xl leading-none wrap-anywhere">{movie.title}</h1>
          <p className="mt-2 text-muted">{metaLine(movie)}</p>
          <p>{movie.genre}</p>
          {movie.cast.length > 0 && (
            <p className="mt-2 text-sm leading-5 text-muted wrap-anywhere">
              <span className="font-semibold text-ink">Starring</span> {movie.cast.join(', ')}
            </p>
          )}
          {rating && <p className="mt-3 font-bold">{ratingLabel(rating)}</p>}
        </div>
      </div>
      <ActionBar
        labels={{ left: 'Not for me', up: 'Seen it', right: 'Want to watch' }}
        allowed={rating ? new Set(['up', 'right']) : new Set(['left', 'up', 'right'])}
        chosen={choice === 'want_to_watch' ? 'right' : rating ? 'up' : choice === 'not_interested' ? 'left' : null}
        onAction={(d) => (d === 'up' ? show(true) : choose(d === 'left' ? 'not_interested' : 'want_to_watch'))}
      />
      {movie.reason && <blockquote className="rounded-button bg-surface p-4">{movie.reason}</blockquote>}
      <p className="text-muted">{movie.synopsis}</p>
      <Trailer id={movie.tmdbId} />
      <Providers id={movie.tmdbId} />
      <RatingSheet open={open} movieTitle={movie.title} current={rating} onRate={choose} onClose={() => show(false)} />
    </main>
  );
}
