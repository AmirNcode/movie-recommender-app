import { NightRoom } from '@/components/night/room';
import { lastNickname } from '@/lib/last-nickname';
import { normalizeMovieNightCode } from '@/lib/movie-night';
import { createClient } from '@/lib/supabase/server';
import Link from 'next/link';

export const metadata = { title: 'Movie Night | Filmmoo', robots: { index: false, follow: false } };

export default async function JoinRoom({ params }: { params: Promise<{ code: string }> }) {
  const code = normalizeMovieNightCode((await params).code);
  if (!code) return <main className="p-8">Invalid invite. <Link className="underline" href="/join">Enter a code</Link></main>;
  const { data: { user } } = await (await createClient()).auth.getUser();
  return <NightRoom key={code} code={code} nickname={user ? await lastNickname(user.id) : ''} />;
}
