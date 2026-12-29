import { ratingArgs } from '../../lib/ratings';
import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CardAction } from '@/types/cards';
import type { Database } from '@/types/supabase';
import { admin, createTestUser, deleteTestUsers } from './helpers';

type Client = SupabaseClient<Database>;
type State = Database['public']['Enums']['swipe_action'];

const LONG_AGO = '2026-01-02T03:04:05.678901+00:00';

let user: { id: string; client: Client };
let nextMovie = 900001;

beforeAll(async () => {
  user = await createTestUser();
});
afterAll(deleteTestUsers);

const record = (movie: number, action: CardAction, op = randomUUID(), client = user.client) =>
  client.rpc('record_card_action', { p_op_id: op, p_tmdb_movie_id: movie, ...ratingArgs(action) });
const undo = (op: string, client = user.client) => client.rpc('undo_card_action', { p_op_id: op });

async function rows(movie: number) {
  const mine = <T extends 'swipe_states' | 'watchlists' | 'swipe_events' | 'user_movie_queue'>(table: T) =>
    // In a fixed order, so that two reads of the same rows are equal.
    admin.from(table as 'swipe_states').select('*').eq('user_id', user.id).eq('tmdb_movie_id', movie).order('id');
  const [state, saved, events, queue] = await Promise.all([
    mine('swipe_states'),
    mine('watchlists'),
    mine('swipe_events'),
    mine('user_movie_queue'),
  ]);
  for (const result of [state, saved, events, queue]) expect(result.error).toBeNull();
  return { state: state.data!, saved: saved.data!, events: events.data!, queue: queue.data! };
}

async function insert(table: 'swipe_states' | 'watchlists' | 'user_movie_queue', row: Record<string, unknown>) {
  const { error } = await admin.from(table as 'swipe_states').insert({ user_id: user.id, ...row } as never);
  expect(error).toBeNull();
}

const save = (movie: number) =>
  insert('watchlists', {
    tmdb_movie_id: movie,
    movie_title: 'Saved title',
    recommendation_reason: 'Because you loved Heat.',
    source: 'recommendation',
    created_at: LONG_AGO,
    updated_at: LONG_AGO,
  });

describe('record, then undo', () => {
  it.each<[State | null, boolean, CardAction, State, boolean]>([
    // state before, on list before, action, state after, on list after
    [null, false, 'want_to_watch', 'want_to_watch', true],
    [null, false, 'not_interested', 'not_interested', false],
    [null, false, 'loved', 'loved', false],
    ['want_to_watch', true, 'watched', 'watched', false],
    ['want_to_watch', true, 'not_interested', 'not_interested', false],
    ['loved', false, 'want_to_watch', 'loved', true],
    ['loved', true, 'not_interested', 'loved', false],
    ['loved', true, 'disliked', 'disliked', false],
    [null, true, 'not_interested', 'not_interested', false],
    ['unwatched', false, 'want_to_watch', 'want_to_watch', true],
  ])('%s (on list: %s) + %s = %s (on list: %s)', async (before, onList, action, after, onListAfter) => {
    const movie = nextMovie++;
    if (before) {
      await insert('swipe_states', { tmdb_movie_id: movie, latest_action: before, updated_at: LONG_AGO });
    }
    if (onList) await save(movie);
    const earlier = await rows(movie);

    const op = randomUUID();
    expect(await record(movie, action, op)).toMatchObject({ error: null, data: 'recorded' });
    const now = await rows(movie);
    expect(now.state).toMatchObject([{ latest_action: after }]);
    expect(now.saved).toHaveLength(onListAfter ? 1 : 0);
    expect(now.events).toMatchObject([{ action, client_op_id: op }]);

    expect(await undo(op)).toMatchObject({ error: null, data: 'undone' });
    expect(await rows(movie)).toEqual(earlier);
  });
});

it('records an op once, however often it is sent', async () => {
  const movie = nextMovie++;
  const op = randomUUID();
  expect((await record(movie, 'loved', op)).data).toBe('recorded');
  expect((await record(movie, 'loved', op)).data).toBe('duplicate');
  expect((await rows(movie)).events).toHaveLength(1);
});

it('records an op once when two copies arrive together', async () => {
  const movie = nextMovie++;
  const op = randomUUID();
  const both = await Promise.all([record(movie, 'loved', op), record(movie, 'loved', op)]);
  expect(both.map((result) => result.data).sort()).toEqual(['duplicate', 'recorded']);
  expect((await rows(movie)).events).toHaveLength(1);
});

it('undoes an op once', async () => {
  const op = randomUUID();
  await record(nextMovie++, 'loved', op);
  expect((await undo(op)).data).toBe('undone');
  expect((await undo(op)).data).toBe('not_found');
});

it('will not undo an op that a newer one on the same movie replaced', async () => {
  const movie = nextMovie++;
  const older = randomUUID();
  await record(movie, 'loved', older);
  await record(movie, 'disliked');
  const before = await rows(movie);
  expect((await undo(older)).data).toBe('superseded');
  expect(await rows(movie)).toEqual(before);
});

it('puts an undone card back at the front of the deck', async () => {
  const movie = nextMovie++;
  const other = nextMovie++;
  await insert('user_movie_queue', { tmdb_movie_id: other, queue_rank: 1 });
  await insert('user_movie_queue', { tmdb_movie_id: movie, queue_rank: 7 });

  const op = randomUUID();
  await record(movie, 'loved', op);
  expect((await rows(movie)).queue).toMatchObject([{ consumed_at: expect.any(String) }]);

  await undo(op);
  const active = await admin
    .from('user_movie_queue')
    .select('tmdb_movie_id')
    .eq('user_id', user.id)
    .is('consumed_at', null)
    .is('discarded_at', null)
    .order('queue_rank');
  expect(active.data!.map((row) => row.tmdb_movie_id)).toEqual([movie, other]);
});

it('leaves the deck alone when the undone action did not come from it', async () => {
  const movie = nextMovie++;
  await insert('user_movie_queue', { tmdb_movie_id: movie, queue_rank: 9 });
  await record(movie, 'watched');
  const rerate = randomUUID();
  await record(movie, 'loved', rerate);
  await undo(rerate);
  const after = await rows(movie);
  expect(after.state).toMatchObject([{ latest_action: 'watched' }]);
  expect(after.queue).toMatchObject([{ consumed_at: expect.any(String) }]);
});

it('keeps the movie details from the cache with the swipe', async () => {
  const movie = nextMovie++;
  await record(movie, 'want_to_watch');
  const title = `Seed Movie ${String(movie - 900000).padStart(3, '0')}`;
  const after = await rows(movie);
  expect(after.events).toMatchObject([{ movie_title: title, source: 'swipe' }]);
  expect(after.saved).toMatchObject([{ movie_title: title, source: 'swipe' }]);
});

it('uses the saved copy of a movie that left the cache', async () => {
  const movie = 800001;
  await save(movie);
  expect((await record(movie, 'loved')).data).toBe('recorded');
  expect((await rows(movie)).events).toMatchObject([{ movie_title: 'Saved title' }]);
});

it('refuses a movie nobody has heard of, and the old unwatched action', async () => {
  expect((await record(800002, 'loved')).error?.message).toBe('unknown_movie');
  expect((await record(nextMovie, 'unwatched' as CardAction)).error?.message).toBe('invalid_action');
  expect((await rows(nextMovie)).events).toEqual([]);
});

describe('forget_movie', () => {
  it('removes the rating and leaves the list alone', async () => {
    const movie = nextMovie++;
    await record(movie, 'loved');
    await record(movie, 'want_to_watch');
    const { error } = await user.client.rpc('forget_movie', { p_op_id: randomUUID(), p_tmdb_movie_id: movie });
    expect(error).toBeNull();
    const after = await rows(movie);
    expect(after.state).toEqual([]);
    expect(after.saved).toHaveLength(1);
  });

  it('stops an earlier swipe from being undone into an old rating', async () => {
    const movie = nextMovie++;
    await record(movie, 'watched');
    const op = randomUUID();
    await record(movie, 'loved', op);
    await user.client.rpc('forget_movie', { p_op_id: randomUUID(), p_tmdb_movie_id: movie });
    expect((await undo(op)).data).toBe('superseded');
    expect((await rows(movie)).state).toEqual([]);
  });
});

describe('a write sent again after its answer was lost', () => {
  const forget = (movie: number, op: string) => user.client.rpc('forget_movie', { p_op_id: op, p_tmdb_movie_id: movie });

  it('does not forget a rating that was given since', async () => {
    const movie = nextMovie++;
    await record(movie, 'disliked');
    const [forgetting, rating] = [randomUUID(), randomUUID()];
    expect((await forget(movie, forgetting)).data).toBe('forgotten');
    await record(movie, 'loved', rating);
    const before = await rows(movie);
    expect((await forget(movie, forgetting)).data).toBe('duplicate');
    expect((await record(movie, 'loved', rating)).data).toBe('duplicate');
    expect(await rows(movie)).toEqual(before);
    expect(before.state).toMatchObject([{ latest_action: 'loved' }]);
  });

  it('does not bring back an undone swipe', async () => {
    const movie = nextMovie++;
    const op = randomUUID();
    await record(movie, 'want_to_watch', op);
    await undo(op);
    expect((await record(movie, 'want_to_watch', op)).data).toBe('duplicate');
    expect(await rows(movie)).toEqual({ state: [], saved: [], events: [], queue: [] });
  });

  it('does not save a swipe that arrives after its undo', async () => {
    const movie = nextMovie++;
    const op = randomUUID();
    expect((await undo(op)).data).toBe('not_found');
    expect((await record(movie, 'loved', op)).data).toBe('duplicate');
    expect((await rows(movie)).events).toEqual([]);
  });

  it('ends without the swipe when it and its undo run at the same time', async () => {
    for (let i = 0; i < 8; i++) {
      const movie = nextMovie++;
      const op = randomUUID();
      await Promise.all([record(movie, 'loved', op), undo(op)]);
      expect(await rows(movie)).toMatchObject({ state: [], events: [] });
    }
  });

  it('remembers ids for each person apart', async () => {
    const movie = nextMovie++;
    const op = randomUUID();
    const other = await createTestUser();
    await undo(op, other.client);
    expect((await record(movie, 'loved', op)).data).toBe('recorded');
    expect((await user.client.from('finished_card_ops').select('user_id').neq('user_id', user.id)).data).toEqual([]);
  });
});

it('leaves a movie on the list that something else added after the swipe', async () => {
  const movie = nextMovie++;
  const op = randomUUID();
  await record(movie, 'loved', op);
  await insert('watchlists', { tmdb_movie_id: movie, movie_title: 'From a movie night', source: 'recommendation' });
  expect((await undo(op)).data).toBe('undone');
  const after = await rows(movie);
  expect(after.state).toEqual([]);
  expect(after.saved).toMatchObject([{ movie_title: 'From a movie night' }]);
});

it("keeps one person out of another's swipes", async () => {
  const movie = nextMovie++;
  const op = randomUUID();
  await record(movie, 'loved', op);

  const other = await createTestUser();
  expect((await undo(op, other.client)).data).toBe('not_found');
  await other.client.rpc('forget_movie', { p_op_id: randomUUID(), p_tmdb_movie_id: movie });
  expect((await other.client.from('swipe_events').select('id').eq('client_op_id', op)).data).toEqual([]);
  expect((await rows(movie)).state).toMatchObject([{ latest_action: 'loved' }]);
});

it('refuses a visitor who is not signed in', async () => {
  const visitor = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
  );
  const denied = { code: '42501' };
  expect((await record(nextMovie, 'loved', randomUUID(), visitor)).error).toMatchObject(denied);
  expect((await undo(randomUUID(), visitor)).error).toMatchObject(denied);
  expect((await visitor.rpc('forget_movie', { p_op_id: randomUUID(), p_tmdb_movie_id: nextMovie })).error).toMatchObject(denied);
});

it('leaves the function the live app uses working', async () => {
  const movie = nextMovie++;
  const { data, error } = await user.client.rpc('record_swipe_event', {
    p_tmdb_movie_id: movie,
    p_action: 'unwatched',
    p_movie_title: 'Old app',
  });
  expect(error).toBeNull();
  expect(data).toBe(true);
  expect((await rows(movie)).state).toMatchObject([{ latest_action: 'unwatched' }]);
});

it('keeps the exact score through a change, undo, and library read', async () => {
  const movie = 900099;
  await record(movie, 2.5).throwOnError();
  const op = randomUUID();
  await record(movie, 4.5, op).throwOnError();
  const before = await rows(movie);
  expect(before.state[0]).toMatchObject({ latest_action: 'loved', score: 4.5 });
  await undo(op).throwOnError();
  expect((await rows(movie)).state[0]).toMatchObject({ latest_action: 'meh', score: 2.5 });
  const library = await user.client.rpc('get_library', { p_list: 'seen' }).throwOnError();
  expect(library.data.find((row) => row.tmdb_movie_id === movie)).toMatchObject({ rating: 'meh', score: 2.5 });
  for (const score of [2.25, 2.5, 6]) {
    const { error } = await user.client.rpc('record_card_action', {
      p_op_id: randomUUID(), p_tmdb_movie_id: movie, p_action: 'loved', p_score: score,
    });
    expect(error?.message).toBe('invalid_score');
  }
});
