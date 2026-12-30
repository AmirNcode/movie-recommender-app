'use client';
import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Deck } from '@/components/deck/deck';
import { Sheet } from '@/components/ui/sheet';
import { readTrial, saveTrial, storage, type TrialSwipe } from '@/lib/trial';
import { SEEN_NEEDED } from '@/lib/taste-card';
import { trialRemaining, trialTaste } from '@/lib/trial-taste';
import { TasteCardImage } from '@/components/taste/taste-card';
import type { MovieCard, CardAction } from '@/types/cards';
import { useDeck } from '@/components/deck-provider';
import { useOutbox } from '@/components/outbox-provider';
const signup = (label: string) => (
  <Link className="grid min-h-12 place-items-center rounded-button bg-red px-6 font-bold" href="/signup">
    {label}
  </Link>
);
export function Onboarding({ movies, total }: { movies: MovieCard[]; total: number }) {
  const { act } = useDeck();
  const { flush } = useOutbox();
  const router = useRouter();
  const [remaining, set] = useState(movies);
  const ready = total + movies.length - remaining.length >= 5;
  return (
    <main className="mx-auto flex h-[calc(100dvh-var(--tabs-height))] w-full max-w-md flex-col gap-3 p-4">
      <header className="flex items-center justify-between">
        <h1 className="font-title text-3xl">Rate a few familiar movies</h1>
        <button
          className="min-h-11 px-3"
          onClick={async () => {
            await Promise.race([flush(), new Promise((r) => setTimeout(r, 2000))]);
            router.replace('/swipe');
          }}
        >
          {ready ? 'Done' : 'Skip'}
        </button>
      </header>
      <Cards
        movies={remaining}
        choose={(movie, action) => {
          act(movie, action);
          set(remaining.slice(1));
        }}
      />
    </main>
  );
}
export function TrialDeck({ movies }: { movies: MovieCard[] }) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return <VisitorDeck key={String(hydrated)} movies={movies} hydrated={hydrated} />;
}
function subscribe() {
  return () => {};
}
function VisitorDeck({ movies, hydrated }: { movies: MovieCard[]; hydrated: boolean }) {
  const [swipes, set] = useState<TrialSwipe[]>(() => (hydrated ? readTrial(storage(), Date.now()) : []));
  const remaining = trialRemaining(movies, swipes);
  const { card, stats } = trialTaste(movies, swipes);
  const [prompt, show] = useState(movies.length > 0 && remaining.length === 0);

  function choose(movie: MovieCard, action: CardAction) {
    const next = [...swipes, { tmdbId: movie.tmdbId, action, opId: crypto.randomUUID() }];
    saveTrial(storage(), next, Date.now());
    set(next);
    const hasNewCard = !card && trialTaste(movies, next).card !== null;
    if (next.length === 5 || hasNewCard || trialRemaining(movies, next).length === 0) show(true);
  }
  const needed = SEEN_NEEDED - stats.seen;

  return (
    <>
      {remaining.length > 0 ? (
        <Cards movies={remaining} choose={choose} />
      ) : (
        <div className="grid gap-3">
          {signup(card ? 'Create account to keep your card' : 'Create account')}
          {card && (
            <button className="min-h-12 rounded-button bg-raised font-bold" onClick={() => show(true)}>
              See your taste card
            </button>
          )}
        </div>
      )}
      <Sheet open={prompt} title={card ? 'Your first taste card' : 'Keep your swipes'} onClose={() => show(false)}>
        {card ? (
          <>
            <TasteCardImage card={card} className="mx-auto mb-5 max-w-72" />
            {signup('Create account to keep it')}
          </>
        ) : (
          <>
            <p className="mb-5 text-muted">
              {remaining.length > 0
                ? `Create an account to save your movies and see your daily picks. Rate ${needed} more ${needed === 1 ? 'movie' : 'movies'} you have seen to get your taste card.`
                : 'Create an account and keep swiping to get your card.'}
            </p>
            {signup('Create account')}
          </>
        )}
        {remaining.length > 0 && (
          <button className="min-h-12 w-full" onClick={() => show(false)}>
            Keep swiping
          </button>
        )}
      </Sheet>
    </>
  );
}
function Cards({ movies, choose }: { movies: MovieCard[]; choose: (movie: MovieCard, action: CardAction) => void }) {
  return (
    <Deck
      movies={movies}
      allowed={new Set(['left', 'right', 'up'])}
      labels={{ left: 'Not for me', right: 'Want to watch', up: 'Seen it' }}
      onAction={(m, d, r) => choose(m, r ?? (d === 'right' ? 'want_to_watch' : 'not_interested'))}
      empty={<p>All done!</p>}
    />
  );
}
