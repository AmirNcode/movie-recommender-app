import { afterAll, expect, it } from 'vitest';
import { ONBOARDING_TITLES } from '@/lib/onboarding-titles';
import { admin, createTestUser, deleteTestUsers } from './helpers';

afterAll(deleteTestUsers);

it('has 100 pool movies and the onboarding movies', async () => {
  // Discovery may cache additional movies. Check every seed id and rank.
  const pool = await admin
    .from('movies_cache')
    .select('tmdb_movie_id,pool_rank')
    .not('pool_rank', 'is', null)
    .order('pool_rank');
  expect(pool.error).toBeNull();
  expect(pool.data?.map((row) => row.tmdb_movie_id)).toEqual(Array.from({ length: 100 }, (_, i) => 900001 + i));

  const onboarding = await admin
    .from('movies_cache')
    .select('tmdb_movie_id, title, pool_rank')
    .in(
      'tmdb_movie_id',
      ONBOARDING_TITLES.map((movie) => movie.tmdbId),
    );
  expect(onboarding.error).toBeNull();
  const titles = new Map(onboarding.data!.map((row) => [row.tmdb_movie_id, row.title]));
  for (const movie of ONBOARDING_TITLES) expect(titles.get(movie.tmdbId)).toBe(movie.title);
  expect(onboarding.data!.every((row) => row.pool_rank === null)).toBe(true);
});

it('matches movies of the same genre first', async () => {
  const { id } = await createTestUser();
  const genreZero = Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0));

  const { data, error } = await admin.rpc('match_candidates', {
    p_user_id: id,
    p_query: JSON.stringify(genreZero),
    p_count: 30,
  });

  expect(error).toBeNull();
  expect(data).toHaveLength(30);
  expect(data!.slice(0, 20).map((row) => row.tmdb_movie_id % 5)).toEqual(Array(20).fill(0));
  expect(data!.slice(20).every((row) => row.tmdb_movie_id % 5 !== 0)).toBe(true);
});
