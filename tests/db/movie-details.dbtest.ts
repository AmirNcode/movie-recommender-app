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

it('does not offer an old decision after forgetting a rating', async () => {
  const { client } = await createTestUser();
  await client
    .rpc('record_card_action', { p_op_id: crypto.randomUUID(), p_action: 'loved', p_tmdb_movie_id: 900001 })
    .throwOnError();
  await client.rpc('forget_movie', { p_op_id: crypto.randomUUID(), p_tmdb_movie_id: 900001 }).throwOnError();
  expect(await loadMovieDetails(client, 900001)).toMatchObject({ rating: null, decision: null });
});
