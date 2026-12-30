import { describe, expect, it } from 'vitest';
import type { TasteProfile } from '@/lib/taste-profile';
import { fillVaried, fits, isSameSeries, rejectedGenres, shortlist } from './variety';

let nextId = 1;
const film = (title: string, genre: string | null) => ({ tmdbId: nextId++, title, genre });
const titles = (movies: { title: string }[]) => movies.map((movie) => movie.title);

// Five picks that were really shown on one day.
const marvel = [
  film('Eternals', 'Science Fiction, Action, Adventure'),
  film('Ant-Man', 'Science Fiction, Action, Adventure'),
  film('Ant-Man and the Wasp', 'Action, Adventure, Science Fiction'),
  film('Black Widow', 'Action, Adventure, Science Fiction'),
  film('Avengers: Age of Ultron', 'Adventure, Action, Science Fiction'),
];
const others = [
  film('Heat', 'Crime, Drama'),
  film('Up', 'Animation, Family'),
  film('Alien', 'Horror, Science Fiction'),
  film('Up in the Air', 'Comedy, Romance'),
  film('Knives Out', 'Mystery, Comedy'),
];

describe('fillVaried', () => {
  it('shows one Marvel film, not five, when there is anything else', () => {
    const picks = fillVaried([], [...marvel, ...others], 5);
    expect(picks).toHaveLength(5);
    expect(titles(picks).filter((title) => titles(marvel).includes(title))).toEqual(['Eternals']);
    expect(new Set(picks.map((pick) => pick.genre!.split(', ')[0])).size).toBe(5);
  });

  it('goes by the order it is given', () => {
    expect(titles(fillVaried([], others, 3))).toEqual(['Heat', 'Up', 'Alien']);
  });

  it('counts what was already chosen', () => {
    const picks = fillVaried([marvel[0]], [...marvel, ...others], 3);
    expect(titles(picks)).toEqual(['Eternals', 'Heat', 'Up']);
  });

  it('tries every movie before it loosens the rule', () => {
    const dramas = Array.from({ length: 40 }, (_, i) => film(`Drama ${100 + i}`, 'Drama'));
    expect(titles(fillVaried([], [...dramas, ...others.slice(1)], 5))).toEqual([
      'Drama 100',
      'Up',
      'Alien',
      'Up in the Air',
      'Knives Out',
    ]);
  });

  it('still finds five of one genre, and never the same movie twice', () => {
    const dramas = Array.from({ length: 8 }, (_, i) => film(`Drama ${100 + i}`, 'Drama'));
    const picks = fillVaried([], [...dramas, ...dramas], 5);
    expect(new Set(picks).size).toBe(5);
    expect(fillVaried([], dramas.slice(0, 3), 5)).toHaveLength(3);
    expect(fillVaried([], [film('A', null), film('B', null)], 5)).toHaveLength(2);
  });

  it('keeps an avoided genre for last, wherever it is listed', () => {
    const scary = film('Thriller Night', 'Thriller, Horror');
    expect(titles(fillVaried([], [scary, ...others], 3, new Set(['Horror'])))).toEqual(['Heat', 'Up', 'Up in the Air']);
    expect(titles(fillVaried([], [scary], 1, new Set(['Horror'])))).toEqual(['Thriller Night']);
  });
});

describe('fits', () => {
  it('allows one shared genre at first, then two', () => {
    const a = film('A', 'Action, Adventure, Comedy');
    const b = film('B', 'Adventure, Action, Drama');
    expect(fits(b, [a], 0)).toBe(false);
    expect(fits(b, [a], 1)).toBe(true);
  });
  it('allows two of one main genre before giving up on the rule', () => {
    const [a, b, c] = ['A', 'B', 'C'].map((title) => film(title, 'Drama'));
    expect(fits(b, [a], 1)).toBe(false);
    expect(fits(b, [a], 2)).toBe(true);
    expect(fits(c, [a, b], 2)).toBe(false);
    expect(fits(c, [a, b], 3)).toBe(true);
    expect(fits(a, [a], 3)).toBe(false);
  });
});

describe('isSameSeries', () => {
  it.each([
    ['Avengers: Endgame', 'Avengers: Infinity War'],
    ['Ant-Man', 'Ant-Man and the Wasp'],
    ['The Matrix', 'The Matrix Reloaded'],
    ['Toy Story 2', 'Toy Story 3'],
    ['Rocky', 'Rocky IV'],
    ['Amélie', 'Amelie'],
  ])('%s and %s', (a, b) => {
    expect(isSameSeries(a, b)).toBe(true);
    expect(isSameSeries(b, a)).toBe(true);
  });
  it.each([
    ['Up', 'Up in the Air'],
    ['Heat', 'Heathers'],
    ['It', 'It Follows'],
    ['Black Widow', 'Black Swan'],
    ['1917', '2012'],
  ])('not %s and %s', (a, b) => expect(isSameSeries(a, b)).toBe(false));
});

it('offers the AI a mix, closest first, and tops up when there is too little', () => {
  const dramas = Array.from({ length: 10 }, (_, i) => film(`Drama ${100 + i}`, 'Drama'));
  expect(titles(shortlist([...dramas, ...others], 5, 2))).toEqual(['Drama 100', 'Drama 101', 'Heat', 'Up', 'Alien']);
  expect(titles(shortlist(dramas, 4, 2))).toEqual(['Drama 100', 'Drama 101', 'Drama 102', 'Drama 103']);
});

it('calls a genre rejected after three passes and no likes', () => {
  const entry = (genre: string) => ({ tmdbId: nextId++, title: 'x', year: 0, director: '', genre });
  const profile: TasteProfile = {
    loved: [entry('Drama, War')],
    watched: [],
    wanted: [],
    disliked: [entry('Horror, War')],
    notInterested: [entry('Horror, War'), entry('Horror, Thriller'), entry('War'), entry('Unknown Genre'), entry('')],
    unwatched: [],
    seenTitles: [],
  };
  expect([...rejectedGenres(profile)]).toEqual(['Horror']);
});
