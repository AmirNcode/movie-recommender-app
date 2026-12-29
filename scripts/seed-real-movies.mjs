/**
 * Adds 100 popular TMDB movies, with posters, to the LOCAL database for visual
 * work. They rank ahead of the synthetic ones, so they come first in the deck.
 * `npm run db:reset` removes them; the database tests expect them to be gone.
 *
 * Usage: npm run db:seed:real
 */
import { usRating } from '../lib/mpa.mjs';
import { createClient } from '@supabase/supabase-js';
import { assertLocalUrl, loadLocalEnv } from './local-env.mjs';

const COUNT = 100;
const PER_PAGE = 20;

const env = loadLocalEnv();
assertLocalUrl(env.NEXT_PUBLIC_SUPABASE_URL);

async function tmdb(path, params = {}) {
  const url = new URL(`https://api.themoviedb.org/3${path}`);
  url.search = new URLSearchParams({ language: 'en-US', ...params, api_key: env.TMDB_API_KEY }).toString();
  const response = await fetch(url);
  // The address holds the key, so only the path goes in the message.
  if (!response.ok) throw new Error(`TMDB ${path} answered ${response.status}`);
  return response.json();
}

const popular = new Map();
for (let page = 1; popular.size < COUNT && page <= (COUNT / PER_PAGE) * 2; page++) {
  const { results } = await tmdb('/movie/popular', { page: String(page) });
  for (const movie of results) {
    if (movie.poster_path && popular.size < COUNT) popular.set(movie.id, movie);
  }
}

const rows = [];
const ids = [...popular.keys()];
for (let i = 0; i < ids.length; i += 10) {
  const details = await Promise.all(
    ids.slice(i, i + 10).map((id) => tmdb(`/movie/${id}`, { append_to_response: 'credits,release_dates' }))
  );
  for (const movie of details) {
    rows.push({
      tmdb_movie_id: movie.id,
      title: movie.title,
      mpa_rating: usRating(movie.release_dates?.results),
      year: Number.parseInt(movie.release_date?.slice(0, 4), 10) || null,
      director: movie.credits?.crew?.find((person) => person.job === 'Director')?.name ?? null,
      genre: movie.genres?.map((genre) => genre.name).join(', ') || null,
      synopsis: movie.overview || null,
      poster_url: `https://image.tmdb.org/t/p/w500${movie.poster_path}`,
      popularity: movie.popularity,
      vote_average: movie.vote_average,
      vote_count: movie.vote_count,
      source_tier: 'mainstream',
      pool_rank: rows.length - COUNT,
    });
  }
}

const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
});
const { error } = await admin.from('movies_cache').upsert(rows);
if (error) throw new Error(`Could not save the movies: ${error.message}`);
console.log(`Added ${rows.length} movies to the local database.`);
