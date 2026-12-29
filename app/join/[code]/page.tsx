import { NightRoom } from '@/components/night/room';
import { normalizeMovieNightCode } from '@/lib/movie-night';
import Link from 'next/link';

export const metadata = { title: 'Movie Night | Filmmoo', robots: { index: false, follow: false } };

export default async function JoinRoom({ params }: { params: Promise<{ code: string }> }) {
  const code = normalizeMovieNightCode((await params).code);
  if (!code) return <main className="p-8">Invalid invite. <Link className="underline" href="/join">Enter a code</Link></main>;
  return <NightRoom key={code} code={code} />;
}
