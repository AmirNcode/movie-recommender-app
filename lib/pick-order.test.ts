import { describe, expect, it } from 'vitest';
import type { DailyPick } from '@/types/picks';
import { isNewDay, nextUndecided } from './pick-order';

const picksWithDecided = (...decided: number[]): DailyPick[] =>
  [1, 2, 3, 4, 5].map((position) => ({
    tmdbId: position,
    title: `Movie ${position}`,
    year: null,
    director: null,
    genre: null,
    synopsis: '',
    posterUrl: null,
    position,
    reason: 'Because.',
    decision: decided.includes(position) ? { action: 'loved', opId: 'op' } : null,
  }));

describe('nextUndecided', () => {
  it.each([
    [0, [], 1],
    [1, [2, 4], 3],
    [5, [2, 4], 1],
    [3, [1, 2, 4, 5], 3],
    [2, [1, 2, 3, 4, 5], null],
  ])('from %i with %j decided gives %s', (from, decided, expected) => {
    expect(nextUndecided(picksWithDecided(...decided), from)).toBe(expected);
  });
});

describe('isNewDay', () => {
  // Local times, as on the person's own clock.
  it('is only once the local date has passed the one shown', () => {
    expect(isNewDay('2026-12-31', new Date(2026, 11, 31, 23, 59))).toBe(false);
    expect(isNewDay('2026-12-31', new Date(2027, 0, 1, 0, 0))).toBe(true);
  });
  it('is not when the clock has moved back', () => {
    expect(isNewDay('2026-12-31', new Date(2026, 11, 30, 12, 0))).toBe(false);
  });
});
