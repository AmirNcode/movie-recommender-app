import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Library | Filmmoo' };

export default function LibraryPage() {
  return (
    <main className="mx-auto w-full max-w-lg px-5 pt-[calc(env(safe-area-inset-top)+20px)]">
      <h1 className="font-title text-5xl">Library</h1>
      <p className="mt-3 text-muted">Coming soon.</p>
    </main>
  );
}
