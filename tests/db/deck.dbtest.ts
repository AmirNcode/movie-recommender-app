import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { admin, createTestUser, deleteTestUsers } from './helpers';

// Work that the app does after it has answered. Next.js runs it for a request.
const later = vi.hoisted(() => ({ jobs: [] as Array<() => Promise<unknown>> }));
vi.mock('next/server', () => ({ after: (job: () => Promise<unknown>) => later.jobs.push(job) }));

const { loadDeck } = await import('@/lib/deck');

let user: Awaited<ReturnType<typeof createTestUser>>;
beforeEach(async () => {
  later.jobs = [];
  user = await createTestUser();
});
afterAll(deleteTestUsers);

const finishLaterJobs = () => Promise.all(later.jobs.splice(0).map((job) => job()));

async function waiting() {
  const { count, error } = await admin
    .from('user_movie_queue')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .is('consumed_at', null)
    .is('discarded_at', null);
  expect(error).toBeNull();
  return count;
}

it('gives a new person 20 different movies, then tops the deck up to 60', async () => {
  const deck = await loadDeck(user.id);
  expect(new Set(deck.map((movie) => movie.tmdbId)).size).toBe(20);
  await finishLaterJobs();
  expect(await waiting()).toBe(60);
});

it('never deals a movie they have swiped', async () => {
  const first = await loadDeck(user.id);
  await finishLaterJobs();
  const swiped = first.slice(0, 3).map((movie) => movie.tmdbId);
  for (const id of swiped) {
    const { error } = await user.client.rpc('record_card_action', {
      p_op_id: randomUUID(),
      p_tmdb_movie_id: id,
      p_action: 'watched',
    });
    expect(error).toBeNull();
  }
  const second = (await loadDeck(user.id)).map((movie) => movie.tmdbId);
  expect(second).toHaveLength(20);
  expect(second).toEqual(expect.arrayContaining(first.slice(3).map((movie) => movie.tmdbId)));
  for (const id of swiped) expect(second).not.toContain(id);
});

it('leaves missing details empty instead of making them up', async () => {
  const bare = 700201;
  const added = await admin
    .from('movies_cache')
    .upsert({ tmdb_movie_id: bare, title: 'Bare', director: 'Unknown Director', genre: 'Unknown Genre', year: 0 });
  expect(added.error).toBeNull();
  try {
    const queued = await admin.rpc('enqueue_user_movies', {
      p_user_id: user.id,
      p_movies: [{ tmdb_movie_id: bare, source_tier: 'mainstream' }],
    });
    expect(queued.error).toBeNull();
    expect(await loadDeck(user.id)).toEqual([
      { tmdbId: bare, title: 'Bare', year: null, director: null, genre: null, synopsis: '', posterUrl: null, mpaRating: null },
    ]);
  } finally {
    await admin.from('user_movie_queue').delete().eq('tmdb_movie_id', bare);
    await admin.from('movies_cache').delete().eq('tmdb_movie_id', bare);
  }
});
