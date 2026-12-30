import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TasteCardImage } from '@/components/taste/taste-card';
import { getSharedTaste } from '@/lib/shared-taste';
import { createClient } from '@/lib/supabase/server';
import { describeCard } from '@/lib/taste-card';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const taste = await getSharedTaste((await params).id);
  const robots = { index: false, follow: false };
  if (!taste) return { title: 'Card not found | Filmmoo', robots };

  const { card, id, revision } = taste;
  const title = card.name ? `${card.name}’s taste card` : 'A taste card';
  const description = describeCard(card);
  const images = [{ url: `/t/${id}/image?v=${revision}`, width: 1200, height: 630, alt: title }];
  return {
    title: `${title} | Filmmoo`,
    description,
    robots,
    openGraph: { title, description, type: 'website', images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

export default async function SharedTastePage({ params }: Props) {
  const taste = await getSharedTaste((await params).id);
  if (!taste) notFound();

  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center gap-5 px-4 pt-[calc(env(safe-area-inset-top)+8px)]">
      <header className="flex w-full items-center justify-between">
        <Link href="/" className="inline-flex min-h-11 items-center font-title text-4xl">
          Filmmoo
        </Link>
        {!user && (
          <Link href="/login" className="grid min-h-11 place-items-center px-2 font-bold">
            Sign in
          </Link>
        )}
      </header>
      <h1 className="w-full font-title text-4xl leading-[0.95] text-balance wrap-anywhere">
        {taste.card.name ?? 'Someone'} shared a taste card. What’s yours?
      </h1>
      <TasteCardImage card={taste.card} />
      {/* Stays in view, because on most phones the card fills the screen. */}
      <div className="sticky bottom-0 mt-auto grid w-full gap-2 bg-ground pt-3 pb-[calc(env(safe-area-inset-bottom)+12px)] text-center">
        {/* The landing page sends signed-in people to the deck, so they go to their card. */}
        <Link
          href={user ? '/library/taste' : '/'}
          className="grid min-h-14 place-items-center rounded-button bg-red text-[17px] font-bold"
        >
          Get my taste card
        </Link>
        {!user && <p className="text-[15px] text-muted">Swipe a few movies. No account needed.</p>}
      </div>
    </main>
  );
}
