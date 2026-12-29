import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Profile | Filmmoo' };

export default function ProfilePage() {
  return (
    <main className="mx-auto w-full max-w-lg px-5 pt-[calc(env(safe-area-inset-top)+20px)]">
      <h1 className="font-title text-5xl">Profile</h1>
      <p className="mt-3 text-muted">Coming soon.</p>
    </main>
  );
}
