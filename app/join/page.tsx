import { CodeEntry } from '@/components/night/setup';
import Link from 'next/link';

export default function Join() {
  return <main className="mx-auto max-w-md space-y-6 px-5 py-12">
    <Link href="/" className="text-muted">← Filmmoo</Link>
    <h1 className="font-title text-5xl">Join Movie Night</h1>
    <CodeEntry />
    <p className="text-muted">No account needed. Choose a nickname on the next screen.</p>
  </main>;
}
