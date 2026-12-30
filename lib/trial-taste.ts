import { buildTaste, type TasteEntry } from '@/lib/taste-card';
import type { MovieCard } from '@/types/cards';
import type { TrialSwipe } from './trial';

/** Offered to everyone. The rest is for people who have not seen enough of these. */
const FIRST = 12;

type Rated = TrialSwipe & { action: TasteEntry['action'] };
const isRating = (swipe: TrialSwipe) => swipe.action !== 'want_to_watch' && swipe.action !== 'not_interested';

export const ratingsIn = (swipes: TrialSwipe[]) => swipes.filter(isRating).length;

/** The card of a visitor without an account. Made in the browser: nothing is sent anywhere. */
export function trialTaste(movies: MovieCard[], swipes: TrialSwipe[]) {
  const entries = swipes
    .filter((swipe): swipe is Rated => swipe.action !== 'want_to_watch')
    .flatMap(({ tmdbId, action }): TasteEntry[] => {
      const movie = movies.find((candidate) => candidate.tmdbId === tmdbId);
      return movie ? [{ ...movie, action }] : [];
    });
  return buildTaste(entries.reverse());
}

/** What is left to swipe: more than the first movies only when those did not make a card. */
export function trialRemaining(movies: MovieCard[], swipes: TrialSwipe[]): MovieCard[] {
  const left = (some: MovieCard[]) => some.filter((movie) => !swipes.some((swipe) => swipe.tmdbId === movie.tmdbId));
  const first = left(movies.slice(0, FIRST));
  if (first.length > 0) return first;
  const rest = movies.slice(FIRST);
  const hasStartedRest = left(rest).length < rest.length;
  return hasStartedRest || !trialTaste(movies, swipes).card ? left(rest) : [];
}
