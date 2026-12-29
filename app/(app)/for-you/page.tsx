import type { Metadata } from 'next';
import { ForYou } from '@/components/for-you/for-you';

export const metadata: Metadata = { title: 'For you | Filmmoo' };

/** The browser asks for the picks: only it knows the person's date, and preloading must not make any. */
export default function ForYouPage() {
  return (
    <main className="mx-auto flex h-[calc(100dvh-var(--tabs-height))] w-full max-w-md lg:max-w-4xl flex-col px-4 pt-[env(safe-area-inset-top)] pb-4">
      <h1 className="flex h-14 shrink-0 items-center font-title text-3xl">For you</h1>
      <ForYou />
    </main>
  );
}
