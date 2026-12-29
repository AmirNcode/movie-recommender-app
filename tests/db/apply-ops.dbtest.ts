import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { applyOps } from '@/lib/apply-ops';
import type { OutboxOp } from '@/lib/outbox';
import type { CardAction } from '@/types/cards';
import { admin, createTestUser, deleteTestUsers } from './helpers';

const request = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => request.client }));
vi.mock('@/lib/request-ip', () => ({ getClientIp: async () => '127.0.0.1' }));
const { POST } = await import('@/app/api/actions/route');

let user: Awaited<ReturnType<typeof createTestUser>>;
beforeEach(async () => {
  user = await createTestUser();
  request.client = user.client;
});
afterAll(deleteTestUsers);

const act = (tmdbId: number, action: CardAction = 'watched') =>
  ({ id: randomUUID(), kind: 'act', tmdbId, action }) as const;
const statuses = (results: { status: string }[]) => results.map((result) => result.status);

async function events() {
  const { data, error } = await admin.from('swipe_events').select('tmdb_movie_id').eq('user_id', user.id).order('created_at');
  expect(error).toBeNull();
  return data!.map((row) => row.tmdb_movie_id);
}
const send = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request('http://localhost:3000/api/actions', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000', host: 'localhost:3000', 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })
  );

it('saves a batch once, however often it is sent', async () => {
  const ops = [act(900001), act(900002, 'loved'), act(900003, 'want_to_watch')];
  expect(statuses(await applyOps(user.client, ops))).toEqual(['done', 'done', 'done']);
  expect(statuses(await applyOps(user.client, ops))).toEqual(['done', 'done', 'done']);
  expect(await events()).toEqual([900001, 900002, 900003]);
});

it('runs them in order', async () => {
  const wrong = act(900001, 'disliked');
  const ops: OutboxOp[] = [
    wrong,
    { id: randomUUID(), kind: 'undo', targetId: wrong.id },
    act(900001, 'loved'),
    act(900002),
    { id: randomUUID(), kind: 'forget', tmdbId: 900002 },
  ];
  expect(statuses(await applyOps(user.client, ops))).toEqual(['done', 'done', 'done', 'done', 'done']);
  const { data } = await admin.from('swipe_states').select('tmdb_movie_id, latest_action').eq('user_id', user.id);
  expect(data).toEqual([{ tmdb_movie_id: 900001, latest_action: 'loved' }]);
});

it('counts an undo with nothing to undo as done', async () => {
  const first = act(900001);
  await applyOps(user.client, [first, act(900001, 'loved')]);
  const results = await applyOps(user.client, [
    { id: randomUUID(), kind: 'undo', targetId: first.id },
    { id: randomUUID(), kind: 'undo', targetId: randomUUID() },
  ]);
  expect(statuses(results)).toEqual(['done', 'done']);
});

it('rejects a movie we do not know, and goes on', async () => {
  expect(statuses(await applyOps(user.client, [act(12), act(900001)]))).toEqual(['rejected', 'done']);
  expect(await events()).toEqual([900001]);
});

it('stops at any other error, so that order is kept', async () => {
  const broken = {
    rpc: vi
      .fn()
      .mockResolvedValueOnce({ data: 'recorded', error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'timeout' } }),
  } as unknown as typeof user.client;
  expect(statuses(await applyOps(broken, [act(1), act(2), act(3)]))).toEqual(['done', 'retry', 'retry']);
  expect(broken.rpc).toHaveBeenCalledTimes(2);

  const down = { rpc: vi.fn().mockRejectedValue(new Error('fetch failed')) } as unknown as typeof user.client;
  expect(statuses(await applyOps(down, [act(1)]))).toEqual(['retry']);
});

it('answers the browser with a result for each', async () => {
  const op = act(900001);
  const response = await send({ userId: user.id, ops: [op] });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ results: [{ id: op.id, status: 'done' }] });
});

it('saves nothing when any part of a batch is wrong', async () => {
  const good = act(900001);
  const bad: unknown[] = [
    {},
    { ops: [good] },
    { userId: 7, ops: [good] },
    { userId: user.id, ops: [] },
    { userId: user.id, ops: 'x' },
    { userId: user.id, ops: Array.from({ length: 21 }, () => act(900001)) },
    { userId: user.id, ops: [good, { ...good, id: 'not-a-uuid' }] },
    { userId: user.id, ops: [good, { id: randomUUID(), kind: 'undo', targetId: 'not-a-uuid' }] },
    { userId: user.id, ops: [good, { ...act(900002), action: 'unwatched' }] },
  ];
  for (const body of bad) expect((await send(body)).status).toBe(400);
  expect((await send({ userId: user.id, ops: [good] }, { origin: 'https://evil.test' })).status).toBe(400);
  expect(await events()).toEqual([]);
});

it('answers 401 to someone who is signed out', async () => {
  request.client = { auth: { getUser: async () => ({ data: { user: null }, error: null }) } };
  expect((await send({ userId: user.id, ops: [act(900001)] })).status).toBe(401);
});

it('never saves one person’s swipes to the account of another who signed in meanwhile', async () => {
  const anna = user;
  const ben = await createTestUser();
  const op = act(900001);
  request.client = ben.client;
  expect((await send({ userId: anna.id, ops: [op] })).status).toBe(401);
  const { data } = await admin.from('swipe_events').select('id').in('user_id', [anna.id, ben.id]);
  expect(data).toEqual([]);

  request.client = anna.client;
  expect((await send({ userId: anna.id, ops: [op] })).status).toBe(200);
  expect(await events()).toEqual([900001]);
});
