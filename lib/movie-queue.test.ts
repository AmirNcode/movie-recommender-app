import { expect, it, vi } from 'vitest';

const answer = vi.hoisted(() => ({ data: null as unknown, error: null as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/admin', () => {
  const query: object = new Proxy(
    {},
    { get: (_, key) => (key === 'then' ? (done: (value: unknown) => void) => done(answer) : () => query) }
  );
  return { createAdminClient: () => ({ from: () => query }) };
});

const { getActiveQueueForUser } = await import('./movie-queue');

it('tells a failed read apart from an empty deck', async () => {
  answer.data = [];
  expect(await getActiveQueueForUser('anna')).toEqual([]);
  answer.data = null;
  answer.error = { message: 'timeout' };
  await expect(getActiveQueueForUser('anna')).rejects.toThrow('timeout');
});
