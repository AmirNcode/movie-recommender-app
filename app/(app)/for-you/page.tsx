import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'For you | Filmmoo' };

export default function ForYouPage() {
  return (
    <main className="mx-auto w-full max-w-lg px-5 pt-[calc(env(safe-area-inset-top)+20px)]">
      <h1 className="font-title text-5xl">For you</h1>
      <p className="mt-3 text-muted">Coming soon.</p>
    </main>
  );
}
