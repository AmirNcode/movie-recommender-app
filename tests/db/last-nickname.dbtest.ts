import { afterAll, expect, it } from 'vitest';
import { lastNickname } from '@/lib/last-nickname';
import { generateMovieNightCode } from '@/lib/movie-night';
import { admin, createTestUser, deleteTestUsers } from './helpers';

afterAll(deleteTestUsers);

const host = (account: string, nickname: string) =>
  admin
    .rpc('night_step', {
      p_code: generateMovieNightCode(),
      p_command: 'create',
      p_account: account,
      p_input: { nickname, rule: 'everyone', genres: [], ratings: [] },
    })
    .throwOnError();

it('is the name from the latest room, and only ever this person’s own', async () => {
  const [anna, ben, cleo] = await Promise.all([createTestUser(), createTestUser(), createTestUser()]);
  await host(anna.id, 'Annie');
  await host(ben.id, 'Benny');
  expect(await lastNickname(anna.id)).toBe('Annie');
  await host(anna.id, 'Popcorn');
  expect(await lastNickname(anna.id)).toBe('Popcorn');
  expect(await lastNickname(ben.id)).toBe('Benny');
  expect(await lastNickname(cleo.id)).toBe('');
});

it('is empty when it cannot be read, so the form still opens', async () => {
  expect(await lastNickname('not-an-id')).toBe('');
});
