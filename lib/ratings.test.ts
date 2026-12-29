import { expect, it } from 'vitest';
import { isScore, ratingArgs, verdict } from './ratings';
import { isOutboxOp } from './outbox';
import { usRating } from './mpa.mjs';

it('retains all half points and maps the full scale', () => {
  const expected = ['disliked', 'disliked', 'meh', 'meh', 'watched', 'watched', 'watched', 'loved', 'loved'];
  expected.forEach((label, index) => {
    const score = 1 + index / 2;
    if (!isScore(score)) throw Error('invalid score');
    expect(verdict(score)).toBe(label);
    expect(ratingArgs(score)).toEqual({ p_action: label, p_score: score });
    expect(isOutboxOp({ kind: 'act', id: 'test', tmdbId: 1, action: score })).toBe(true);
  });
  for (const value of [0, 0.5, 1.1, 5.5, NaN, '3']) expect(isScore(value)).toBe(false);
});

it('uses only US releases, keeps the stricter certificate and leaves unknowns unrated', () => {
  const releases = (region: string, ...ratings: string[]) => ({
    iso_3166_1: region, release_dates: ratings.map((certification) => ({ certification }))
  });
  expect(usRating([releases('CA', 'R'), releases('US', 'PG-13', 'PG')])).toBe('PG-13');
  expect(usRating([releases('US', 'NC-17', 'R')])).toBe('NC-17');
  expect(usRating([releases('CA', 'G'), releases('US', 'NR', '')])).toBeNull();
});
