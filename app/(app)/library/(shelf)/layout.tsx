import { Suspense, type ReactNode } from 'react';
import Link from 'next/link';
import { CircleUserRound } from 'lucide-react';
import { TastePreview, TastePreviewSpace } from '@/components/taste/taste-preview';

/** A layout, so that switching lists does not load the taste card again. */
export default function ShelfLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-xl space-y-5 px-4 pt-[calc(env(safe-area-inset-top)+20px)] pb-6 lg:max-w-none lg:px-10">
      <header className="flex items-center justify-between">
        <h1 className="font-title text-5xl">Library</h1>
        <Link className="grid size-12 lg:hidden place-items-center" aria-label="Profile" href="/profile">
          <CircleUserRound size={30} />
        </Link>
      </header>
      <Suspense fallback={<TastePreviewSpace />}>
        <TastePreview />
      </Suspense>
      {children}
    </main>
  );
}
