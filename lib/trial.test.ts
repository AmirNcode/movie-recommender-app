import { it, expect } from 'vitest';
import { ONBOARDING_TITLES } from './onboarding-titles';
import { afterImport, clearTrial, readTrial, saveTrial, validTrial, type TrialSwipe } from './trial';
it('stores trial choices for seven days and tolerates unavailable or corrupt storage', () => {
  let raw = '';
  const storage = {
    getItem: () => raw,
    setItem: (_: string, value: string) => {
      raw = value;
    },
    removeItem: () => {
      raw = '';
    },
  } as unknown as Storage;
  const rows = [{ opId: crypto.randomUUID(), tmdbId: 278, action: 'loved' as const }];
  saveTrial(storage, rows, 10);
  expect(readTrial(storage, 11)).toEqual(rows);
  expect(readTrial(storage, 10 + 7 * 86400000)).toEqual([]);
  raw = '{';
  expect(readTrial(storage, 11)).toEqual([]);
  saveTrial(null, rows, 0);
  clearTrial(null);
  expect(readTrial(null, 11)).toEqual([]);
});

const all = (action: TrialSwipe['action']) =>
  ONBOARDING_TITLES.map(({ tmdbId }) => ({ opId: crypto.randomUUID(), tmdbId, action }));

it('accepts a choice for every trial movie, and no more', () => {
  expect(ONBOARDING_TITLES).toHaveLength(24);
  expect(validTrial(all('loved'))).toBe(true);
  expect(validTrial([...all('loved'), all('loved')[0]])).toBe(false);
});

it('refuses a movie or a choice that is there twice', () => {
  const [first, second] = all('loved');
  expect(validTrial([first, second])).toBe(true);
  expect(validTrial([first, { ...second, tmdbId: first.tmdbId }])).toBe(false);
  expect(validTrial([first, { ...second, opId: first.opId.toUpperCase() }])).toBe(false);
});

it('opens the taste card after an import that saved enough ratings for one', () => {
  const card = all(5).slice(0, 5);
  const noCard = all('want_to_watch').slice(0, 5);
  const from = (path: string) => new URL(path, 'https://filmmoo.test');
  const saved = { total: 5, rated: 5 };
  expect(afterImport(from('/onboarding'), card, saved)).toBe('/library/taste');
  expect(afterImport(from('/swipe'), card, saved)).toBe('/library/taste');
  // One of the five was not saved, for example because the movie is gone.
  expect(afterImport(from('/swipe'), card, { total: 5, rated: 4 })).toBe('https://filmmoo.test/swipe');
  // Someone with many ratings, who only tried a few movies before signing in.
  expect(afterImport(from('/onboarding'), noCard, { total: 90, rated: 80 })).toBe('/swipe');
  expect(afterImport(from('/onboarding'), noCard.slice(1), { total: 4, rated: 0 })).toBe('https://filmmoo.test/onboarding');
  expect(afterImport(from('/movie/5?from=swipe'), card, saved)).toBe('https://filmmoo.test/movie/5?from=swipe');
});
