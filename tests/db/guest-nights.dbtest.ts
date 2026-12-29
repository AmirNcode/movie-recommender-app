import { createHash, randomBytes, randomInt } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { generateMovieNightCode } from '@/lib/movie-night';
import type { Json } from '@/types/supabase';
import { admin, createTestUser, deleteTestUsers } from './helpers';

let host: Awaited<ReturnType<typeof createTestUser>>;
const movie = randomInt(1500000000, 1900000000);
let inserted = false;

beforeAll(async () => {
  host = await createTestUser();
  await admin.from('movies_cache').insert({
    tmdb_movie_id: movie, title: 'Night fixture', genre: 'Comedy', mpa_rating: 'PG',
    poster_url: '/fixture.jpg', popularity: 999999,
  }).throwOnError();
  inserted = true;
});

afterAll(async () => {
  await deleteTestUsers();
  if (inserted) await admin.from('movies_cache').delete().eq('tmdb_movie_id', movie).throwOnError();
});

function step(code: string, command: string, guest = 0, input: Json = {}) {
  return admin.rpc('night_step', {
    p_code: code, p_command: command, p_input: input,
    ...(guest ? { p_guest_hash: String(guest).padStart(64, '0') } : { p_account: host.id }),
  });
}

async function create(rule = 'everyone') {
  const code = generateMovieNightCode();
  await step(code, 'create', 0, { nickname: 'Host', rule, genres: ['Comedy'], ratings: ['PG'] }).throwOnError();
  return code;
}

it('admits nine guests under concurrent joins and keeps ballots private', async () => {
  const code = await create();
  const joins = await Promise.all(Array.from({ length: 12 }, (_, i) =>
    step(code, 'join', i + 1, { nickname: 'Player ' + i })));
  expect(joins.filter(j => !j.error)).toHaveLength(9);
  expect(joins.filter(j => j.error?.message === 'room_full')).toHaveLength(3);
  expect((await step(code, 'read')).data).toMatchObject({ threshold: 10 });
  expect((await host.client.from('night_members').select('*')).error?.code).toBe('42501');
  expect((await host.client.rpc('night_step', { p_code: code, p_command: 'read', p_account: host.id })).error).toBeTruthy();
});

it('limits controls to the host and requires a strict majority, even for an even group', async () => {
  const code = await create('majority');
  expect((await step(code, 'start')).error?.message).toBe('need_players');
  expect((await step(code, 'join', 1, { nickname: 'HOST' })).error?.message).toBe('name_taken');
  for (const id of [1, 2, 3]) await step(code, 'join', id, { nickname: 'Guest ' + id }).throwOnError();
  for (const cmd of ['start', 'configure', 'end'])
    expect((await step(code, cmd, 1)).error?.message).toBe('host_only');
  expect((await step(code, 'start').throwOnError()).data).toMatchObject({ phase: 'active', threshold: 3 });
  expect((await step(code, 'join', 4, { nickname: 'Late' })).error?.message).toBe('already_started');
  for (const id of [0, 1])
    expect((await step(code, 'vote', id, { movie, yes: true }).throwOnError()).data).toMatchObject({ phase: 'active' });
  expect((await step(code, 'vote', 1, { movie, yes: true })).error?.message).toBe('stale_vote');
  expect((await step(code, 'vote', 2, { movie, yes: true }).throwOnError()).data).toMatchObject({ phase: 'matched' });
  await step(code, 'end').throwOnError();
  expect((await step(code, 'read', 3)).data).toEqual({ phase: 'ended' });
});

it('expires the invite and membership after 24 hours', async () => {
  const code = await create();
  await admin.from('night_rooms').update({ created_at: new Date(Date.now() - 86401000).toISOString() })
    .eq('code', code).throwOnError();
  expect((await step(code, 'read')).data).toEqual({ phase: 'ended' });
  expect((await step(code, 'join', 1, { nickname: 'Late' })).data).toEqual({ phase: 'ended' });
});

it('saves the majority winner once on signup even if the guest voted no', async () => {
  const code = await create('majority');
  const secret = randomBytes(32).toString('hex');
  const guest = { p_code: code, p_guest_hash: createHash('sha256').update(secret).digest('hex') };
  await admin.rpc('night_step', { ...guest, p_command: 'join', p_input: { nickname: 'New' } }).throwOnError();
  await step(code, 'join', 1, { nickname: 'Other' }).throwOnError();
  await step(code, 'start').throwOnError();
  await admin.rpc('night_step', { ...guest, p_command: 'vote', p_input: { movie, yes: false } }).throwOnError();
  for (const id of [0, 1]) await step(code, 'vote', id, { movie, yes: true }).throwOnError();
  const user = await createTestUser();
  const claim = () => user.client.rpc('claim_night_choices', { p_secret: secret }).throwOnError();
  expect((await claim()).data).toBe(1);
  expect((await claim()).data).toBe(0);
  const saved = await admin.from('watchlists').select('tmdb_movie_id').eq('user_id', user.id).throwOnError();
  expect(saved.data).toEqual([{ tmdb_movie_id: movie }]);
});
