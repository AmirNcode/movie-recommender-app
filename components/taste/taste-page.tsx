'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useOutbox } from '@/components/outbox-provider';
import { Message } from '@/components/ui/message';
import { useToast } from '@/components/ui/toast';
import { SEEN_NEEDED, type TasteCard, type TasteStats } from '@/lib/taste-card';
import { GenreChart } from './genre-chart';
import { ShareSheet, UNSAVED } from './share-sheet';
import { FINISH_COLORS, TasteCardImage } from './taste-card';

const button = 'grid min-h-14 place-items-center rounded-button px-4 text-[17px] font-bold disabled:opacity-60';

export function TastePage({
  userId,
  taste,
  isShared,
}: {
  userId: string;
  taste: { card: TasteCard | null; stats: TasteStats } | null;
  isShared: boolean;
}) {
  const router = useRouter();
  const { flush, hasWaiting } = useOutbox();
  const [isSharing, setSharing] = useState(false);

  // The card was made before the swipes that are still on their way.
  useEffect(() => {
    if (hasWaiting()) void flush().then(() => router.refresh());
    // Only what was waiting when the page opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="mx-auto w-full max-w-xl px-4 pt-[calc(env(safe-area-inset-top)+12px)] pb-8 lg:max-w-5xl lg:px-10">
      <Link href="/library" className="inline-flex min-h-11 items-center font-semibold">
        ← Back to Library
      </Link>
      <h1 className="mb-4 font-title text-5xl">Your taste card</h1>
      {!taste ? (
        <Message title="Your card did not load" actions={[{ label: 'Try again', onClick: () => router.refresh() }]} />
      ) : (
        <div className="grid grid-cols-1 justify-items-center gap-8 lg:grid-cols-[400px_minmax(0,1fr)] lg:gap-14">
          <div className="grid w-full max-w-100 grid-cols-1 content-start gap-4">
            {taste.card ? (
              <>
                <TasteCardImage card={taste.card} />
                <div className="grid grid-cols-[1fr_auto] gap-2.5">
                  <button type="button" className={`${button} bg-red`} onClick={() => setSharing(true)}>
                    Share card
                  </button>
                  <SaveImage userId={userId} />
                </div>
                <p className="text-[15px] text-muted">
                  Sharing makes a public link. It shows your card name, never your email or
                  movies you disliked.
                </p>
              </>
            ) : (
              <LockedCard seen={taste.stats.seen} />
            )}
          </div>
          <div className="grid w-full content-start gap-8">
            {taste.card && <Progress finish={taste.card.finish} stats={taste.stats} />}
            <GenreChart genres={taste.stats.byGenre} />
          </div>
        </div>
      )}
      {/* The link outlives the card, for example after a rating was removed. */}
      {isShared && !taste?.card && (
        <section className="mt-8 grid max-w-100 gap-3">
          <p className="text-muted">Your card from before is still shared.</p>
          <button type="button" className={`${button} bg-raised`} onClick={() => setSharing(true)}>
            Stop sharing
          </button>
        </section>
      )}
      <ShareSheet
        userId={userId}
        open={isSharing}
        isStopping={!taste?.card}
        onClose={() => {
          setSharing(false);
          if (!taste?.card) router.refresh();
        }}
      />
    </main>
  );
}

function SaveImage({ userId }: { userId: string }) {
  const toast = useToast();
  const { flush, hasWaiting } = useOutbox();
  const [isBusy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      await flush();
      if (hasWaiting()) return toast(UNSAVED);
      const response = await fetch('/api/taste/card', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        const { message } = (await response.json()) as { message: string };
        toast(message);
        return;
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await response.blob());
      link.download = 'filmmoo-taste-card.png';
      link.click();
      // Safari reads the file after the click has been handled.
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      toast('Picture saved');
    } catch {
      toast('Your picture could not be made. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" className={`${button} min-w-33 bg-raised`} disabled={isBusy} onClick={() => void save()}>
      {isBusy ? 'Saving…' : 'Save image'}
    </button>
  );
}

function LockedCard({ seen }: { seen: number }) {
  const left = SEEN_NEEDED - seen;
  return (
    <div className="flex aspect-5/7 w-full flex-col items-center justify-center gap-4 rounded-card border-2 border-dashed border-muted/60 p-6 text-center">
      <p className="font-title text-7xl">
        {seen} of {SEEN_NEEDED}
      </p>
      <p className="max-w-64 text-lg text-muted">
        Rate {left} more {left === 1 ? 'movie' : 'movies'} you have seen to get your taste card.
      </p>
      <Link href="/swipe" className={`${button} mt-2 bg-red px-8`}>
        Swipe
      </Link>
    </div>
  );
}

function Progress({ finish, stats: { seen, next } }: { finish: TasteCard['finish']; stats: TasteStats }) {
  return (
    <section className="rounded-button bg-surface p-4">
      <h2 className="flex justify-between gap-4 font-bold">
        <span>{finish} card</span>
        <span>{next ? `${seen} of ${next.at}` : `${seen} seen`}</span>
      </h2>
      {next && (
        <div aria-hidden className="my-3 h-2.5 overflow-hidden rounded-full bg-raised">
          <div
            className="h-full rounded-full"
            style={{ width: `${(seen / next.at) * 100}%`, background: FINISH_COLORS[next.finish].edge }}
          />
        </div>
      )}
      <p className="text-[15px] text-muted">
        {next ? `Rate ${next.at - seen} more to earn ${next.finish}.` : 'This is the highest finish there is.'}
      </p>
    </section>
  );
}
