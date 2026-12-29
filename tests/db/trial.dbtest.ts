import { afterAll, expect, it } from 'vitest';
import { importTrial } from '@/lib/import-trial';
import { createTestUser, deleteTestUsers } from './helpers';
afterAll(deleteTestUsers);
it('rejects invalid trials and preserves previous choices on import and retry', async () => {
  const { client } = await createTestUser();
  const row = { tmdbId: 278, opId: crypto.randomUUID(), action: 'loved' as const };
  for (const swipes of [[{ ...row, tmdbId: 900001 }], [{ ...row, action: 'fake' }], Array(13).fill(row)])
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
    expect(await importTrial(client, rows)).toEqual({ ok: true, data: { imported, total: 3 } });
  expect((await client.from('swipe_events').select('action')).data).toHaveLength(3);
});
