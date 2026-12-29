import { afterAll, it, expect } from 'vitest';
import { admin, createTestUser, deleteTestUsers } from './helpers';
import { loadMovieDetails } from '@/lib/movie-details';
afterAll(deleteTestUsers);
it('prefers cache, isolates saved copies and reasons', async () => {
  const a = await createTestUser(),
    b = await createTestUser();
  await admin
    .from('watchlists')
    .insert(
      [900001, 811111].map((tmdb_movie_id) => ({
        user_id: a.id,
        tmdb_movie_id,
        movie_title: 'Old title',
        recommendation_reason: 'Private reason',
      })),
    )
    .throwOnError();
  expect(await loadMovieDetails(a.client, 900001)).toMatchObject({
    title: 'Seed Movie 001',
    reason: 'Private reason',
    onList: true,
  });
  expect(await loadMovieDetails(b.client, 900001)).toMatchObject({ reason: null, onList: false });
  expect(await loadMovieDetails(a.client, 811111)).toMatchObject({ title: 'Old title' });
  expect(await loadMovieDetails(b.client, 811111)).toBeNull();
});
