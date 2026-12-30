import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { previewTasteCard, removeTasteCard, saveTasteCard } from '@/actions/taste-card';
import { generateMovieNightCode } from '@/lib/movie-night';
import { getSharedTaste } from '@/lib/shared-taste';
import type { ActionResult } from '@/types/actions';
import { admin, createTestUser, deleteTestUsers } from './helpers';

let user: Awaited<ReturnType<typeof createTestUser>>;
// The session and the rate limit need a real request. Everything else is real.
vi.mock('@/lib/api', () => ({
  signedInWithin: async () => ({ ok: true, userId: user.id, client: user.client }),
}));

beforeEach(async () => {
  user = await createTestUser();
  await rate([900001, 900002, 900003, 900004, 900005]);
});
afterAll(deleteTestUsers);

async function rate(movies: number[]) {
  await admin
    .from('swipe_states')
    .insert(movies.map((tmdb_movie_id) => ({ user_id: user.id, tmdb_movie_id, latest_action: 'loved' as const })))
    .throwOnError();
}
async function done<T>(result: Promise<ActionResult<T>>): Promise<T> {
  const answer = await result;
  if (!answer.ok) throw new Error(answer.message);
  return answer.data;
}
const preview = () => done(previewTasteCard({ userId: user.id }));
const save = (over: Partial<Parameters<typeof saveTasteCard>[0]> & { fingerprint: string }) =>
  saveTasteCard({ userId: user.id, name: '', revision: null, ...over });
const rows = async () => (await admin.from('taste_cards').select('*').eq('user_id', user.id).throwOnError()).data!;
const idOf = (url: string) => url.slice('/t/'.length).split('?')[0];

describe('sharing', () => {
  it('stores the card that was looked at, and shows nothing about whose it is', async () => {
    const { card, fingerprint, shared } = await preview();
    expect(shared).toBeNull();
    expect(await rows()).toEqual([]);

    const { url, revision } = await done(save({ fingerprint, name: ' Pop  corn ' }));
    expect(url).toBe(`/t/${idOf(url)}?v=${revision}`);
    const taste = await getSharedTaste(idOf(url));
    expect(taste).toEqual({ id: idOf(url), revision, card: { ...card, name: 'Pop corn' } });
    expect(JSON.stringify(taste)).not.toContain(user.id);
  });

  it('keeps the link when the card is updated, with a new revision', async () => {
    const first = await done(save({ fingerprint: (await preview()).fingerprint, name: 'Popcorn' }));
    await rate([900006]);
    const next = await preview();
    expect(next.shared).toEqual(first);
    expect(next.card).toMatchObject({ name: 'Popcorn', seen: 6 });
    const second = await done(save({ fingerprint: next.fingerprint, revision: first.revision }));
    expect(idOf(second.url)).toBe(idOf(first.url));
    expect(second.revision).not.toBe(first.revision);
    expect((await getSharedTaste(idOf(first.url)))?.card).toMatchObject({ name: null, seen: 6 });
  });

  it('removes the card, and a slow save from another tab cannot bring it back', async () => {
    const { fingerprint } = await preview();
    const { url, revision } = await done(save({ fingerprint }));
    await done(removeTasteCard({ userId: user.id }));
    expect(await getSharedTaste(idOf(url))).toBeNull();
    expect(await save({ fingerprint, revision })).toMatchObject({ ok: false, code: 'changed' });
    // This tab was opened before there was a link at all.
    expect(await save({ fingerprint, revision: null })).toMatchObject({ ok: false, code: 'changed' });
    expect(await rows()).toMatchObject([{ card: null }]);
  });

  it('makes a new link after sharing was stopped, and the old one stays dead', async () => {
    const { fingerprint } = await preview();
    const first = await done(save({ fingerprint, name: 'Popcorn' }));
    await done(removeTasteCard({ userId: user.id }));
    const next = await preview();
    expect(next.shared).toBeNull();
    expect(next.card.name).toBeNull();
    const second = await done(save({ fingerprint, revision: next.revision }));
    expect(idOf(second.url)).not.toBe(idOf(first.url));
    expect(await getSharedTaste(idOf(first.url))).toBeNull();
    expect(await getSharedTaste(idOf(second.url))).not.toBeNull();
  });

  it('makes one link when two tabs create it at the same time', async () => {
    const { fingerprint } = await preview();
    const both = await Promise.all([save({ fingerprint }), save({ fingerprint })]);
    expect(both.map((result) => result.ok).sort()).toEqual([false, true]);
    expect(await rows()).toHaveLength(1);
  });

  it('publishes nothing when the card changed since it was looked at', async () => {
    const { fingerprint } = await preview();
    await rate([900006]);
    expect(await save({ fingerprint })).toMatchObject({ ok: false, code: 'changed' });
    expect(await rows()).toEqual([]);
  });

  it('ignores a card sent by the browser', async () => {
    const { card, fingerprint } = await preview();
    const forged = { userId: user.id, name: '', revision: null, fingerprint, card: { ...card, seen: 9999 } };
    const { url } = await done(saveTasteCard(forged));
    expect((await getSharedTaste(idOf(url)))?.card.seen).toBe(5);
  });
});

describe('refusing', () => {
  it('does nothing for an account that is no longer signed in', async () => {
    const { fingerprint } = await preview();
    const { url } = await done(save({ fingerprint }));
    const other = await createTestUser();
    const refused = { ok: false, code: 'unauthorized' };
    expect(await previewTasteCard({ userId: other.id })).toMatchObject(refused);
    expect(await save({ fingerprint, userId: other.id })).toMatchObject(refused);
    expect(await removeTasteCard({ userId: other.id })).toMatchObject(refused);
    expect(await getSharedTaste(idOf(url))).not.toBeNull();
  });

  it('refuses a name with an @, and input that makes no sense', async () => {
    const { fingerprint } = await preview();
    const invalid = { ok: false, code: 'validation' };
    expect(await save({ fingerprint, name: 'sam@example.com' })).toMatchObject(invalid);
    expect(await save({ fingerprint, revision: 'x' })).toMatchObject(invalid);
    expect(await saveTasteCard(null as never)).toMatchObject(invalid);
    expect(await previewTasteCard(null as never)).toMatchObject(invalid);
  });

  it('has no card to share below five ratings', async () => {
    user = await createTestUser();
    expect(await previewTasteCard({ userId: user.id })).toMatchObject({ ok: false, code: 'no_taste_profile' });
  });
});

it('suggests the Movie Night nickname until there is a link', async () => {
  await admin
    .rpc('night_step', {
      p_code: generateMovieNightCode(),
      p_command: 'create',
      p_account: user.id,
      p_input: { nickname: 'Annie', rule: 'everyone', genres: [], ratings: [] },
    })
    .throwOnError();
  const { card, fingerprint } = await preview();
  expect(card.name).toBe('Annie');
  await done(save({ fingerprint, name: '' }));
  expect((await preview()).card.name).toBeNull();
});

it('finds nothing for a made-up id, and never shows a broken card', async () => {
  expect(await getSharedTaste('../etc')).toBeNull();
  expect(await getSharedTaste(randomUUID())).toBeNull();
  const { data } = await admin
    .from('taste_cards')
    .insert({ user_id: user.id, card: { v: 9 } })
    .select('id')
    .single()
    .throwOnError();
  expect(await getSharedTaste(data.id)).toBeNull();
});
