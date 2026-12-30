import { afterAll, expect, it } from 'vitest';
import { importTrial } from '@/lib/import-trial';
import { ONBOARDING_TITLES } from '@/lib/onboarding-titles';
import { createTestUser, deleteTestUsers } from './helpers';
afterAll(deleteTestUsers);
it('rejects invalid trials and preserves previous choices on import and retry', async () => {
  const { client } = await createTestUser();
  const row = { tmdbId: 278, opId: crypto.randomUUID(), action: 'loved' as const };
  for (const swipes of [[{ ...row, tmdbId: 900001 }], [{ ...row, action: 'fake' }], Array(25).fill(row)])
    expect((await importTrial(client, swipes)).ok).toBe(false);
  for (const [id, action] of [
    [155, 'disliked'],
    [129, 'want_to_watch'],
  ] as const)
    await client
      .rpc('record_card_action', { p_op_id: crypto.randomUUID(), p_tmdb_movie_id: id, p_action: action })
      .throwOnError();
  const rows = [row, ...[155, 129].map((tmdbId) => ({ ...row, tmdbId, opId: crypto.randomUUID() }))];
  for (const imported of [1, 0])
    expect(await importTrial(client, rows)).toEqual({ ok: true, data: { imported, total: 3, rated: 2 } });
  expect((await client.from('swipe_events').select('action')).data).toHaveLength(3);
});

it('imports a choice for all 24 trial movies', async () => {
  const { client } = await createTestUser();
  const swipes = ONBOARDING_TITLES.map(({ tmdbId }) => ({ tmdbId, opId: crypto.randomUUID(), action: 4 as const }));
  expect(await importTrial(client, swipes)).toEqual({ ok: true, data: { imported: 24, total: 24, rated: 24 } });
});

it('continues past an unavailable trial title but retries a transient failure', async () => {
  const { client } = await createTestUser();
  const swipes = [278, 155].map((tmdbId) => ({ tmdbId, opId: crypto.randomUUID(), action: 'loved' as const }));
  // Simulate a cache eviction without deleting a shared seed row.
  const original = client.rpc.bind(client);
  function withFailure(message: string) {
    let first = true;
    const rpc = (...args: Parameters<typeof original>) => {
      if (first) {
        first = false;
        return Promise.resolve({ data: null, error: { message } });
      }
      return original(...args);
    };
    return { rpc, from: client.from.bind(client) } as unknown as typeof client;
  }
  expect((await importTrial(withFailure('timeout'), swipes)).ok).toBe(false);
  expect(await importTrial(withFailure('unknown_movie'), swipes)).toEqual({
    ok: true,
    data: { imported: 1, total: 1, rated: 1, unavailable: 1 },
  });
});
