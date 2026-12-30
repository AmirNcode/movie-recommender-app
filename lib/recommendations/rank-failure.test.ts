import { ApiError } from '@google/genai';
import { expect, it } from 'vitest';
import { RankTimeout, rankFailure } from './rank-failure';

it.each([
  [new RankTimeout(), { kind: 'timeout', errorName: 'RankTimeout' }],
  [new ApiError({ message: 'Loved: Heat, Alien', status: 429 }), { kind: 'http', errorName: 'ApiError', status: 429 }],
  [new SyntaxError('Unexpected token H in Heat'), { kind: 'bad_answer', errorName: 'SyntaxError' }],
  [new TypeError('fetch failed'), { kind: 'other', errorName: 'TypeError' }],
  ['Heat', { kind: 'other', errorName: 'unknown' }],
])('says what kind of failure it was, and never the message', (error, expected) => {
  expect(rankFailure(error)).toEqual(expected);
  expect(JSON.stringify(rankFailure(error))).not.toContain('Heat');
});
