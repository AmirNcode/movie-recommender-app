import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { admin, createTestUser, deleteTestUsers } from './helpers';

const TODAY = '2026-12-28';
const YESTERDAY = '2026-12-27';

const picksFrom = (first: number) =>
  Array.from({ length: 5 }, (_, i) => ({ tmdb_movie_id: first + i, reason: `Reason ${first + i}` }));

let user: Awaited<ReturnType<typeof createTestUser>>;
beforeEach(async () => {
  user = await createTestUser();
});
afterAll(deleteTestUsers);

async function claim(date = TODAY) {
  const { data, error } = await admin.rpc('claim_daily_pick_set', { p_user_id: user.id, p_date: date });
  expect(error).toBeNull();
  return data;
}
async function save(first = 900001, date = TODAY) {
  const { data, error } = await admin.rpc('save_daily_picks', {
    p_user_id: user.id,
    p_date: date,
    p_picks: picksFrom(first),
  });
  expect(error).toBeNull();
  return data;
}
async function release(date = TODAY) {
  const { error } = await admin.rpc('release_daily_pick_set', { p_user_id: user.id, p_date: date });
  expect(error).toBeNull();
}
async function startedSecondsAgo(seconds: number) {
  const { error } = await admin
    .from('daily_pick_sets')
    .update({ started_at: new Date(Date.now() - seconds * 1000).toISOString() })
    .eq('user_id', user.id);
  expect(error).toBeNull();
}
async function savedIds(client = admin) {
  const { data, error } = await client
    .from('daily_picks')
    .select('position, tmdb_movie_id')
    .eq('user_id', user.id)
    .order('position');
  expect(error).toBeNull();
  return data!.map((pick) => pick.tmdb_movie_id);
}

describe('claiming a day', () => {
  it('lets one of two simultaneous requests make the picks', async () => {
    expect((await Promise.all([claim(), claim()])).sort()).toEqual(['claimed', 'making']);
  });

  it('can be claimed again once it has been going for over a minute', async () => {
    expect(await claim()).toBe('claimed');
    await startedSecondsAgo(55);
    expect(await claim()).toBe('making');
    await startedSecondsAgo(61);
    expect(await claim()).toBe('claimed');
    expect(await claim()).toBe('making');
  });

  it('says when the picks are ready', async () => {
    await claim();
    expect(await save()).toBe(true);
    expect(await claim()).toBe('ready');
  });

  it('refuses a day before the newest one, unless that day has picks', async () => {
    await claim();
    await save();
    expect(await claim(YESTERDAY)).toBe('stale');

    const older = await admin
      .from('daily_pick_sets')
      .insert({ user_id: user.id, pick_date: YESTERDAY, status: 'ready' });
    expect(older.error).toBeNull();
    expect(await claim(YESTERDAY)).toBe('ready');
  });
});

describe('saving', () => {
  it('keeps the order given', async () => {
    await claim();
    await save();
    expect(await savedIds()).toEqual([900001, 900002, 900003, 900004, 900005]);
  });

  it('keeps the first set when two are saved', async () => {
    await claim();
    expect(await save(900001)).toBe(true);
    expect(await save(900011)).toBe(false);
    expect(await savedIds()).toEqual([900001, 900002, 900003, 900004, 900005]);
  });

  it('still works when a slower request has released the day meanwhile', async () => {
    await claim();
    await release();
    expect(await save()).toBe(true);
    expect(await claim()).toBe('ready');
  });

  it('refuses the same movie twice, and saves nothing', async () => {
    await claim();
    const { error } = await admin.rpc('save_daily_picks', {
      p_user_id: user.id,
      p_date: TODAY,
      p_picks: [picksFrom(900001)[0], picksFrom(900001)[0]],
    });
    expect(error).not.toBeNull();
    expect(await savedIds()).toEqual([]);
    expect(await claim()).toBe('making');
  });

  it.each([
    ['no picks', []],
    ['six picks', [...picksFrom(900001), { tmdb_movie_id: 900006, reason: 'x' }]],
  ])('refuses %s', async (_, picks) => {
    await claim();
    const { error } = await admin.rpc('save_daily_picks', { p_user_id: user.id, p_date: TODAY, p_picks: picks });
    expect(error?.message).toBe('invalid_picks');
  });
});

describe('releasing', () => {
  it('frees a day that is being made', async () => {
    await claim();
    await release();
    expect(await claim()).toBe('claimed');
  });

  it('never removes finished picks', async () => {
    await claim();
    await save();
    await release();
    expect(await claim()).toBe('ready');
    expect(await savedIds()).toHaveLength(5);
  });
});

describe('access', () => {
  it('lets people read their own picks and nobody else’s', async () => {
    await claim();
    await save();
    const other = await createTestUser();
    expect(await savedIds(user.client)).toHaveLength(5);
    expect(await savedIds(other.client)).toEqual([]);
    const sets = await other.client.from('daily_pick_sets').select('user_id');
    expect(sets).toMatchObject({ data: [], error: null });
  });

  it('lets nobody write them or call the functions', async () => {
    await claim();
    await save();
    const { client, id } = user;
    const denied = { code: '42501' };
    const set = { user_id: id, pick_date: '2026-12-29' };
    const pick = { user_id: id, pick_date: TODAY, position: 1, tmdb_movie_id: 1, reason: 'x' };

    const attempts = await Promise.all([
      client.from('daily_pick_sets').insert(set),
      client.from('daily_pick_sets').update({ status: 'making' }).eq('user_id', id),
      client.from('daily_pick_sets').delete().eq('user_id', id),
      client.from('daily_picks').insert(pick),
      client.from('daily_picks').update({ reason: 'x' }).eq('user_id', id),
      client.from('daily_picks').delete().eq('user_id', id),
      client.rpc('claim_daily_pick_set', { p_user_id: id, p_date: TODAY }),
      client.rpc('save_daily_picks', { p_user_id: id, p_date: TODAY, p_picks: picksFrom(1) }),
      client.rpc('release_daily_pick_set', { p_user_id: id, p_date: TODAY }),
    ]);
    for (const { error } of attempts) expect(error).toMatchObject(denied);
    expect(await savedIds()).toHaveLength(5);
  });
});

describe('acting on a pick', () => {
  const record = (movie: number, action: 'want_to_watch' | 'loved') =>
    user.client.rpc('record_card_action', { p_op_id: randomUUID(), p_tmdb_movie_id: movie, p_action: action });

  it('remembers that it was recommended, with the newest reason', async () => {
    await claim(YESTERDAY);
    await save(900001, YESTERDAY);
    await claim();
    const again = await admin.rpc('save_daily_picks', {
      p_user_id: user.id,
      p_date: TODAY,
      p_picks: [{ tmdb_movie_id: 900001, reason: 'Newer reason' }],
    });
    expect(again.error).toBeNull();

    expect((await record(900001, 'want_to_watch')).error).toBeNull();
    const event = await admin.from('swipe_events').select('*').eq('user_id', user.id).single();
    expect(event.data).toMatchObject({ source: 'recommendation', recommendation_reason: 'Newer reason' });
    const saved = await admin.from('watchlists').select('*').eq('user_id', user.id).single();
    expect(saved.data).toMatchObject({ source: 'recommendation', recommendation_reason: 'Newer reason' });
  });

  it('leaves other movies as swipes', async () => {
    await claim();
    await save();
    expect((await record(900020, 'loved')).error).toBeNull();
    const event = await admin.from('swipe_events').select('*').eq('user_id', user.id).single();
    expect(event.data).toMatchObject({ source: 'swipe', recommendation_reason: null });
  });
});
