import { describe, expect, it } from 'vitest';
import type { Rating } from '@/types/cards';
import { buildTaste, describeCard, isTasteCard, type TasteEntry } from './taste-card';

const POSTER = 'https://image.tmdb.org/t/p/w500/a.jpg';
let n = 0;
const entry = (action: Rating | 'not_interested', over: Partial<TasteEntry> = {}): TasteEntry => ({
  title: `Movie ${++n}`,
  year: 2014,
  director: 'Unknown Director',
  genre: 'Drama',
  posterUrl: POSTER,
  action,
  ...over,
});
const many = (count: number, action: Rating | 'not_interested', over: Partial<TasteEntry> = {}) =>
  Array.from({ length: count }, () => entry(action, over));
const cardOf = (entries: TasteEntry[]) => {
  const { card } = buildTaste(entries);
  if (!card) throw new Error('No card');
  return card;
};

describe('unlocking and finishes', () => {
  it('needs five rated movies, and passes do not count', () => {
    expect(buildTaste([...many(4, 4), ...many(20, 'not_interested')])).toMatchObject({
      card: null,
      stats: { seen: 4, next: { finish: 'Matinee', at: 5 } },
    });
    expect(buildTaste(many(5, 4)).card).not.toBeNull();
  });
  it.each([
    [5, 'Matinee', 25],
    [24, 'Matinee', 25],
    [25, 'Premiere', 75],
    [74, 'Premiere', 75],
    [75, 'Festival', 150],
    [149, 'Festival', 150],
    [150, 'Gold reel', null],
  ])('with %i seen is %s', (count, finish, at) => {
    const { card, stats } = buildTaste(many(count, 4));
    expect(card).toMatchObject({ finish, seen: count });
    expect(stats.next?.at ?? null).toBe(at);
  });
  it('goes by the lifetime count when that is known', () => {
    expect(buildTaste(many(6, 4), 150).card).toMatchObject({ finish: 'Gold reel', seen: 150 });
  });
});

describe('genres', () => {
  it('ranks by how much they liked them, strongest is 1, five at most', () => {
    const card = cardOf([
      ...many(4, 5, { genre: 'Science Fiction, Adventure' }),
      ...many(2, 4, { genre: 'Comedy' }),
      ...many(1, 4, { genre: 'War, Music, Horror, Crime' }),
      ...many(3, 1, { genre: 'Romance' }),
    ]);
    expect(card.genres).toHaveLength(5);
    expect(card.genres[0]).toEqual({ name: 'Science Fiction', share: 1 });
    expect(card.genres[2]).toEqual({ name: 'Comedy', share: 0.25 });
    expect(card.genres[3].share).toBe(0.2);
    expect(card.genres.map((genre) => genre.name)).not.toContain('Romance');
    expect(card.character).toBe('Star Voyager');
  });
  it('lets passes pull a genre down', () => {
    const card = cardOf([...many(3, 4, { genre: 'Horror' }), ...many(2, 4, { genre: 'Comedy' }), ...many(6, 'not_interested', { genre: 'Horror' })]);
    expect(card.genres.map((genre) => genre.name)).toEqual(['Comedy']);
  });
  it('falls back to what they watch most when they like nothing', () => {
    const card = cardOf([...many(4, 1, { genre: 'Horror' }), ...many(2, 1, { genre: 'War' })]);
    expect(card.genres.map((genre) => genre.name)).toEqual(['Horror', 'War']);
    expect(card).toMatchObject({ character: 'Final Survivor', loved: [], decade: null, director: null });
  });
  it.each([null, '', 'Unknown Genre', 'TV Movie'])('still gives a card when every genre is %j', (genre) => {
    const card = cardOf(many(5, 4, { genre }));
    expect(card).toMatchObject({ genres: [], character: 'Movie Explorer' });
    expect(isTasteCard(card)).toBe(true);
  });
  it('counts likes and passes for the private chart, and meh as neither', () => {
    const { stats } = buildTaste([
      ...many(2, 'loved', { genre: 'Drama, War' }),
      entry(4),
      entry('meh'),
      entry(1, { genre: 'War' }),
      ...many(3, 'not_interested', { genre: 'Horror' }),
    ]);
    expect(stats.byGenre).toEqual([
      { name: 'Drama', liked: 3, passed: 0 },
      { name: 'War', liked: 2, passed: 1 },
      { name: 'Horror', liked: 0, passed: 3 },
    ]);
  });
});

describe('favorites', () => {
  it('names a director after two liked movies, never a placeholder', () => {
    const others = many(4, 5);
    expect(cardOf([entry(5, { director: 'Greta Gerwig' }), ...others]).director).toBeNull();
    expect(cardOf([...many(2, 4, { director: 'Greta Gerwig' }), ...others]).director).toBe('Greta Gerwig');
    expect(cardOf([...many(2, 1, { director: 'Greta Gerwig' }), ...others]).director).toBeNull();
  });
  it('takes the decade they like most, the newer one on a tie, and skips missing years', () => {
    expect(cardOf([...many(2, 4, { year: 1994 }), ...many(2, 4, { year: 2003 }), ...many(5, 4, { year: 0 })]).decade).toBe(2000);
    expect(cardOf(many(5, 4, { year: null })).decade).toBeNull();
  });
  it('shows the three highest scores, newest first on a tie', () => {
    const loved = [entry(4.5, { title: 'C' }), entry(5, { title: 'A' }), entry('loved', { title: 'B' }), entry(4, { title: 'D' }), entry(1, { title: 'E' })];
    expect(cardOf(loved).loved.map((movie) => movie.title)).toEqual(['A', 'B', 'C']);
  });
  it('drops posters from anywhere else', () => {
    const card = cardOf(many(5, 5, { posterUrl: 'https://evil.example/a.jpg' }));
    expect(card.loved[0].posterUrl).toBeNull();
  });
  it('drops a poster address that could lead to a full-size picture', () => {
    // People can write their own swipe details, and this resolves to /t/p/original/a.jpg.
    const posterUrl = 'https://image.tmdb.org/t/p/x/../original/a.jpg';
    const card = cardOf(many(5, 5, { posterUrl }));
    expect(card.loved[0].posterUrl).toBeNull();
    expect(isTasteCard({ ...card, loved: [{ title: 'A', posterUrl }] })).toBe(false);
  });
});

describe('trait', () => {
  it.each([
    ['Hard-to-Please', [...many(9, 1), entry(4)]],
    ['Big-Hearted', many(10, 4.5)],
    ['Old-School', [...many(2, 4, { year: 1972 }), ...many(3, 4)]],
    ['Picky', [...many(10, 3.5), ...many(30, 'not_interested', { genre: 'Horror' })]],
    ['Wandering', many(5, 4, { genre: 'War, Music, Horror, Crime, Comedy, Drama' })],
    ['Devoted', many(5, 4)],
    // Reads old verdicts as the slider does: 1, 2, 3 and 5.
    ['Hard-to-Please', [...many(6, 'disliked'), ...many(6, 'meh')]],
    ['Big-Hearted', many(10, 'loved')],
    // The first that fits wins.
    ['Big-Hearted', many(10, 5, { year: 1950 })],
  ] as [string, TasteEntry[]][])('is %s', (trait, entries) => expect(cardOf(entries).trait).toBe(trait));
});

it('puts a card into words, leaving out what it does not have', () => {
  const card = cardOf(many(5, 5, { director: 'Greta Gerwig', title: 'Barbie' }));
  expect(describeCard(card)).toBe(
    'Devoted Tearjerker. Favorite genres: Drama. 5 movies seen. Loves the 2010s. Greta Gerwig fan. Loved: Barbie, Barbie, Barbie.'
  );
  expect(describeCard({ ...card, genres: [], decade: null, director: null, loved: [] })).toBe('Devoted Tearjerker. 5 movies seen.');
});

describe('isTasteCard', () => {
  const card = cardOf([...many(5, 5, { director: 'Greta Gerwig' })]);
  it('accepts what buildTaste makes, with or without a name', () => {
    expect(isTasteCard(card)).toBe(true);
    expect(isTasteCard({ ...card, name: 'Popcorn' })).toBe(true);
    expect(isTasteCard(JSON.parse(JSON.stringify(card)))).toBe(true);
  });
  it.each([
    [null],
    ['card'],
    [{ ...card, v: 2 }],
    [{ ...card, name: 'x'.repeat(25) }],
    [{ ...card, finish: 'Platinum' }],
    [{ ...card, trait: 5 }],
    [{ ...card, seen: -1 }],
    [{ ...card, decade: '1990' }],
    [{ ...card, director: 'x'.repeat(201) }],
    [{ ...card, genres: [{ name: 'Drama', share: 2 }] }],
    [{ ...card, genres: Array(6).fill({ name: 'Drama', share: 1 }) }],
    [{ ...card, loved: [{ title: 'A', posterUrl: 'https://evil.example/a.jpg' }] }],
    [{ ...card, loved: Array(4).fill({ title: 'A', posterUrl: null }) }],
  ])('refuses %j', (value) => expect(isTasteCard(value)).toBe(false));
});

it('leaves out a poster address that is too long to store, so that the card can be shown', () => {
  const posterUrl = `https://image.tmdb.org/t/p/w500/${'a'.repeat(200)}.jpg`;
  const entry = { title: 'Heat', year: 1995, director: null, genre: 'Crime', posterUrl, action: 5 as const };
  const { card } = buildTaste(Array.from({ length: 5 }, () => entry));
  expect(card!.loved[0]).toEqual({ title: 'Heat', posterUrl: null });
  expect(isTasteCard(card)).toBe(true);
});
