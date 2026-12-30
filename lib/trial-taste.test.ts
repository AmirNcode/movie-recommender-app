import { describe, expect, it } from 'vitest';
import type { CardAction, MovieCard } from '@/types/cards';
import type { TrialSwipe } from './trial';
import { ratingsIn, trialRemaining, trialTaste } from './trial-taste';

const movies: MovieCard[] = Array.from({ length: 24 }, (_, i) => ({
  tmdbId: i + 1,
  title: `Movie ${i + 1}`,
  year: 1994,
  director: null,
  genre: 'Drama',
  synopsis: '',
  posterUrl: null,
}));
const swipes = (...actions: CardAction[]): TrialSwipe[] =>
  actions.map((action, i) => ({ opId: crypto.randomUUID(), tmdbId: i + 1, action }));
const times = (count: number, action: CardAction) => Array<CardAction>(count).fill(action);

describe('trialTaste', () => {
  it('makes a card from five ratings, whatever else was swiped', () => {
    const taste = trialTaste(movies, swipes(...times(8, 'want_to_watch'), 'not_interested', 5, 4.5, 'loved', 2, 1));
    expect(taste.card).toMatchObject({ seen: 5, finish: 'Matinee', decade: 1990 });
    expect(taste.card!.loved.map((movie) => movie.title)).toEqual(['Movie 12', 'Movie 10', 'Movie 11']);
  });
  it('has no card at four, and does not count a movie we no longer have', () => {
    expect(trialTaste(movies, swipes(...times(4, 5))).card).toBeNull();
    expect(trialTaste(movies.slice(1), swipes(...times(5, 5))).stats.seen).toBe(4);
  });
});

describe('trialRemaining', () => {
  const ids = (done: TrialSwipe[]) => trialRemaining(movies, done).map((movie) => movie.tmdbId);
  it('offers twelve movies, and stops there for someone with a card', () => {
    expect(ids([])).toHaveLength(12);
    expect(ids(swipes(...times(12, 5)))).toEqual([]);
  });
  it('goes on with twelve more for someone without one, also after they get it', () => {
    expect(ids(swipes(...times(12, 'want_to_watch')))[0]).toBe(13);
    expect(ids(swipes(...times(12, 'want_to_watch'), ...times(5, 5)))).toHaveLength(7);
    expect(ids(swipes(...times(24, 'not_interested')))).toEqual([]);
  });
});

it('counts ratings, not other choices', () => {
  expect(ratingsIn(swipes('want_to_watch', 'not_interested', 1, 'meh'))).toBe(2);
});
