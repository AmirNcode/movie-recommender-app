import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { trialMovies } from '@/lib/trial-movies';
import { Onboarding } from '@/components/trial/trial-deck';
import { ONBOARDING_TITLES } from '@/lib/onboarding-titles';
export default async function Page() {
  const db = await createClient();
  const ids = ONBOARDING_TITLES.map((m) => m.tmdbId);
  const [movies, states, saved, total] = await Promise.all([
    trialMovies(),
    db.from('swipe_states').select('tmdb_movie_id').in('tmdb_movie_id', ids).throwOnError(),
    db.from('watchlists').select('tmdb_movie_id').in('tmdb_movie_id', ids).throwOnError(),
    db.from('swipe_states').select('id', { count: 'exact', head: true }).throwOnError(),
  ]);
  if ((total.count ?? 0) >= 5) redirect('/swipe');
  const done = new Set([...states.data, ...saved.data].map((m) => m.tmdb_movie_id));
  return <Onboarding movies={movies.filter((m) => !done.has(m.tmdbId)).slice(0, 12)} total={total.count ?? 0} />;
}
