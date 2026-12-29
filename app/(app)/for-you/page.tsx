import type { Metadata } from 'next';
import { ForYou, PicksHeader } from '@/components/for-you/for-you';

export const metadata: Metadata = { title: 'For you | Filmmoo' };

/** The browser asks for the picks: only it knows the person's date, and preloading must not make any. */
export default function ForYouPage() {
  return (
    <main className="mx-auto flex min-h-[550px] h-[calc(100dvh-var(--tabs-height))] w-full max-w-md lg:max-w-4xl flex-col px-4 pt-[env(safe-area-inset-top)] pb-4">
      <PicksHeader />
      <ForYou />
    </main>
  );
}
