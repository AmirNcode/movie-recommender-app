import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeEach, expect, it } from 'vitest';
import { loadTaste } from '@/lib/taste';
import type { Database } from '@/types/supabase';
import { loadLocalEnv } from '../../scripts/local-env.mjs';
import { admin, createTestUser, deleteTestUsers } from './helpers';

const env = loadLocalEnv();
const anon = createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

let user: Awaited<ReturnType<typeof createTestUser>>;
beforeEach(async () => {
  user = await createTestUser();
});
afterAll(deleteTestUsers);

type Action = Database['public']['Enums']['swipe_action'];
/** Movie ids from `first`. The first is the oldest. */
async function decide(userId: string, latest_action: Action, count: number, first: number, start = '2026-01-01') {
  await admin
    .from('swipe_states')
    .insert(
      Array.from({ length: count }, (_, i) => ({
        user_id: userId,
        tmdb_movie_id: first + i,
        latest_action,
        updated_at: new Date(Date.parse(start) + i * 1000).toISOString(),
      }))
    )
    .throwOnError();
}
const read = async () => {
  const { data } = await user.client.rpc('get_taste_entries').throwOnError();
  return data as unknown as { seen: number; entries: { title: string; action: unknown; year: number | null }[] };
};

it('gives this person’s ratings and passes, newest first, with the score where there is one', async () => {
  const other = await createTestUser();
  await decide(other.id, 'loved', 3, 900010);
  await admin
    .from('swipe_states')
    .insert([
      { user_id: user.id, tmdb_movie_id: 900001, latest_action: 'loved', score: 4.5, updated_at: '2026-01-01' },
      { user_id: user.id, tmdb_movie_id: 900002, latest_action: 'meh', updated_at: '2026-01-03' },
      { user_id: user.id, tmdb_movie_id: 900003, latest_action: 'not_interested', updated_at: '2026-01-02' },
      { user_id: user.id, tmdb_movie_id: 900004, latest_action: 'want_to_watch', updated_at: '2026-01-04' },
      { user_id: user.id, tmdb_movie_id: 900005, latest_action: 'unwatched', updated_at: '2026-01-05' },
    ])
    .throwOnError();
  const { seen, entries } = await read();
  expect(seen).toBe(2);
  expect(entries.map(({ title, action }) => [title, action])).toEqual([
    ['Seed Movie 002', 'meh'],
    ['Seed Movie 003', 'not_interested'],
    ['Seed Movie 001', 4.5],
  ]);
  expect(entries[2]).toEqual({
    title: 'Seed Movie 001',
    year: 1971,
    director: 'Seed Director 1',
    genre: 'Comedy',
    posterUrl: null,
    action: 4.5,
  });
});

it('goes by the newest rating when the version before this one saved it without a score', async () => {
  await admin
    .from('swipe_states')
    .insert([
      { user_id: user.id, tmdb_movie_id: 900001, latest_action: 'disliked', score: 5, updated_at: '2026-01-02' },
      { user_id: user.id, tmdb_movie_id: 900002, latest_action: 'watched', score: 4, updated_at: '2026-01-01' },
    ])
    .throwOnError();
  expect((await read()).entries.map(({ action }) => action)).toEqual(['disliked', 4]);
});

it('uses the details saved with the newest swipe for a movie we no longer keep', async () => {
  await decide(user.id, 'loved', 2, 800001);
  const event = { user_id: user.id, tmdb_movie_id: 800001, action: 'loved' as const, movie_year: 1999 };
  await admin
    .from('swipe_events')
    .insert([
      { ...event, movie_title: 'Old name', created_at: '2026-01-01' },
      { ...event, movie_title: 'New name', created_at: '2026-01-02' },
    ])
    .throwOnError();
  // 800002 has no details anywhere: it counts, but there is nothing to show.
  expect(await read()).toMatchObject({ seen: 2, entries: [{ title: 'New name', year: 1999 }] });
});

it('counts every rating, past a thousand rows and under thousands of later passes', async () => {
  await decide(user.id, 'loved', 5, 900001, '2020-01-01');
  await decide(user.id, 'watched', 1200, 700000, '2020-01-02');
  await decide(user.id, 'not_interested', 3100, 600000);
  await admin
    .from('swipe_events')
    .insert(
      Array.from({ length: 1200 }, (_, i) => ({
        user_id: user.id,
        tmdb_movie_id: 700000 + i,
        action: 'watched' as const,
        movie_title: `Seen ${i}`,
      }))
    )
    .throwOnError();
  await admin
    .from('swipe_events')
    .insert(
      Array.from({ length: 3100 }, (_, i) => ({
        user_id: user.id,
        tmdb_movie_id: 600000 + i,
        action: 'not_interested' as const,
        movie_title: `Passed ${i}`,
      }))
    )
    .throwOnError();
  const { seen, entries } = await read();
  expect(seen).toBe(1205);
  expect(entries.filter(({ action }) => action !== 'not_interested')).toHaveLength(1205);
  expect(entries.filter(({ action }) => action === 'not_interested')).toHaveLength(3000);

  const taste = await loadTaste(user.client);
  expect(taste.card).toMatchObject({ finish: 'Gold reel', seen: 1205 });
  expect(taste.card!.loved).toHaveLength(3);
});

it('is empty for someone new, and refused to anyone signed out', async () => {
  expect(await read()).toEqual({ seen: 0, entries: [] });
  expect((await loadTaste(user.client)).card).toBeNull();
  expect((await anon.rpc('get_taste_entries')).error?.code).toBe('42501');
});

it('keeps shared cards out of reach of everyone but the server', async () => {
  const card = { user_id: user.id, card: { v: 1 } };
  const { data } = await admin.from('taste_cards').insert(card).select('id').single().throwOnError();
  for (const client of [anon, user.client]) {
    const cards = () => client.from('taste_cards');
    for (const { error } of await Promise.all([
      cards().select('*'),
      cards().insert({ ...card, id: randomUUID() }),
      cards().update({ card: {} }).eq('id', data.id),
      cards().delete().eq('id', data.id),
    ]))
      expect(error?.code).toBe('42501');
  }
  expect((await admin.from('taste_cards').insert(card)).error?.code).toBe('23505');

  await deleteTestUsers();
  expect((await admin.from('taste_cards').select('id').eq('id', data.id).throwOnError()).data).toEqual([]);
});

it('refuses a card that is far too big', async () => {
  const { error } = await admin.from('taste_cards').insert({ user_id: user.id, card: { v: 'x'.repeat(8100) } });
  expect(error?.code).toBe('23514');
});
