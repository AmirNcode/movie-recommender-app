import Link from 'next/link';
import { TrialDeck } from '@/components/trial/trial-deck';
import { trialMovies } from '@/lib/trial-movies';
import { SLOGAN } from '@/lib/brand';
import { SiteFooter } from '@/components/site-footer';
export const dynamic = 'force-dynamic';
export default async function Landing() {
  const movies = await trialMovies();
  return (
    <>
      <main className="mx-auto flex h-dvh min-h-[540px] w-full max-w-md flex-col gap-3 px-4 pt-[calc(8px+env(safe-area-inset-top))] pb-[calc(16px+env(safe-area-inset-bottom))]">
        <header className="flex items-center justify-between">
          <div>
            <span className="block font-title text-4xl leading-none">Filmmoo</span>
            <p className="text-[13px] leading-tight text-muted">{SLOGAN}</p>
          </div>
          <Link href="/join" className="ml-auto grid min-h-11 place-items-center px-2 text-sm font-semibold">
            Join a night
          </Link>
          <Link href="/login" className="grid min-h-11 place-items-center px-3 font-bold">
            Sign in
          </Link>
        </header>
        <h1 className="font-title text-3xl leading-none">Swipe movies. Get five picks a day.</h1>
        <TrialDeck movies={movies} />
        {movies.length > 0 && (
          <Link href="/signup" className="grid min-h-11 place-items-center text-muted">
            Sign up
          </Link>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
