import { genresOf } from '@/lib/recommendations/variety';
import { isScore, verdict } from '@/lib/ratings';
import type { Rating } from '@/types/cards';

/** Plain rules, no AI: free, instant, and the same in the browser and on the server. */

export type TasteEntry = {
  title: string;
  year: number | null;
  director: string | null;
  genre: string | null;
  posterUrl: string | null;
  action: Rating | 'not_interested';
};

const FINISHES = [
  { finish: 'Matinee', at: 5 },
  { finish: 'Premiere', at: 25 },
  { finish: 'Festival', at: 75 },
  { finish: 'Gold reel', at: 150 },
] as const;

export type Finish = (typeof FINISHES)[number]['finish'];

/** Everything a shared card shows, and nothing else. */
export type TasteCard = {
  v: 1;
  name: string | null;
  trait: string;
  character: string;
  finish: Finish;
  /** Favorites first. The first has share 1. */
  genres: { name: string; share: number }[];
  seen: number;
  decade: number | null;
  director: string | null;
  loved: { title: string; posterUrl: string | null }[];
};

/** Only for the person themselves. */
export type TasteStats = {
  seen: number;
  next: { finish: Finish; at: number } | null;
  byGenre: { name: string; liked: number; passed: number }[];
};

export const SEEN_NEEDED = FINISHES[0].at;
export const MAX_CARD_NAME = 24;
const MAX_TEXT = 200;
const MAX_GENRES = 5;
const MIN_SHARE = 0.2;

const CHARACTERS: Record<string, string> = {
  Action: 'Stunt Double',
  Adventure: 'Map Reader',
  Animation: 'Ink Dreamer',
  Comedy: 'Punchline Chaser',
  Crime: 'Getaway Driver',
  Documentary: 'Truth Seeker',
  Drama: 'Tearjerker',
  Family: 'Popcorn Captain',
  Fantasy: 'Spell Keeper',
  History: 'Time Traveler',
  Horror: 'Final Survivor',
  Music: 'Showstopper',
  Mystery: 'Clue Hunter',
  Romance: 'Hopeless Romantic',
  'Science Fiction': 'Star Voyager',
  Thriller: 'Edge Sitter',
  War: 'Front Liner',
  Western: 'Lone Rider',
};

const POINTS = { loved: 2, watched: 1, meh: 0, disliked: -1 } as const;
const OLD_SCORES = { disliked: 1, meh: 2, watched: 3, loved: 5 } as const;

type Rated = TasteEntry & { action: Rating };
const isRated = (entry: TasteEntry): entry is Rated => entry.action !== 'not_interested';
const isLiked = (entry: Rated) => POINTS[verdict(entry.action)] > 0;
const scoreOf = (rating: Rating) => (isScore(rating) ? rating : OLD_SCORES[verdict(rating)]);
/** The genres with a character: not TV Movie, which says nothing about taste. */
const tasteGenres = (entry: TasteEntry) => genresOf(entry.genre).filter((name) => name in CHARACTERS);
/** Exactly a size and a file, because `smallPoster` changes the size and `..` would get around that. */
const isPoster = (url: string | null) =>
  url !== null && url.length <= MAX_TEXT && /^https:\/\/image\.tmdb\.org\/t\/p\/\w+\/[\w-]+\.(jpe?g|png)$/i.test(url);

/** Adds up a number for each name, largest total first. Ties keep the order they came in. */
function rank<T extends string | number>(pairs: [T, number][]): [T, number][] {
  const totals = new Map<T, number>();
  for (const [name, points] of pairs) totals.set(name, (totals.get(name) ?? 0) + points);
  return [...totals].sort((a, b) => b[1] - a[1]);
}

/**
 * What someone's ratings and passes say about them. Entries come newest first.
 * `seen` is their lifetime count, for when `entries` holds only the newest part.
 * There is no card below SEEN_NEEDED.
 */
export function buildTaste(entries: TasteEntry[], seen?: number): { card: TasteCard | null; stats: TasteStats } {
  const rated = entries.filter(isRated);
  const passes = entries.length - rated.length;
  const total = seen ?? rated.length;
  const liked = rated.filter(isLiked);

  const strengths = rank(
    entries.flatMap((entry) => {
      const points = isRated(entry) ? POINTS[verdict(entry.action)] : -0.5;
      return tasteGenres(entry).map((name): [string, number] => [name, points]);
    })
  );
  const positive = strengths.filter(([, points]) => points > 0);
  const favorites = positive.length
    ? positive
    : rank(rated.flatMap((entry) => tasteGenres(entry).map((name): [string, number] => [name, 1])));

  const stats: TasteStats = { seen: total, next: FINISHES.find(({ at }) => total < at) ?? null, byGenre: byGenre(entries) };
  const finish = FINISHES.findLast(({ at }) => total >= at)?.finish;
  if (!finish) return { card: null, stats };

  const decades = rank(liked.flatMap(({ year }): [number, number][] => (year ? [[Math.floor(year / 10) * 10, 1]] : [])));
  const directors = rank(
    liked.flatMap(({ director, action }): [string, number][] =>
      director && director !== 'Unknown Director' ? [[director, POINTS[verdict(action)]]] : []
    )
  ).filter(([name]) => liked.filter((entry) => entry.director === name).length >= 2);

  const card: TasteCard = {
    v: 1,
    name: null,
    trait: traitOf({ rated, liked, passes, positive }),
    character: CHARACTERS[favorites[0]?.[0]] ?? 'Movie Explorer',
    finish,
    genres: favorites.slice(0, MAX_GENRES).map(([name, points]) => ({
      name,
      share: Math.max(MIN_SHARE, Math.round((points / favorites[0][1]) * 100) / 100),
    })),
    seen: total,
    decade: decades.filter(([, count]) => count === decades[0][1]).sort((a, b) => b[0] - a[0])[0]?.[0] ?? null,
    director: directors[0]?.[0].slice(0, MAX_TEXT) ?? null,
    loved: [...liked]
      .sort((a, b) => scoreOf(b.action) - scoreOf(a.action))
      .slice(0, 3)
      .map(({ title, posterUrl }) => ({ title: title.slice(0, MAX_TEXT), posterUrl: isPoster(posterUrl) ? posterUrl : null })),
  };
  return { card, stats };
}

function byGenre(entries: TasteEntry[]): TasteStats['byGenre'] {
  const genres = new Map<string, { name: string; liked: number; passed: number }>();
  for (const entry of entries) {
    const points = isRated(entry) ? POINTS[verdict(entry.action)] : -1;
    if (points === 0) continue;
    for (const name of tasteGenres(entry)) {
      const row = genres.get(name) ?? { name, liked: 0, passed: 0 };
      row[points > 0 ? 'liked' : 'passed'] += 1;
      genres.set(name, row);
    }
  }
  return [...genres.values()].sort((a, b) => b.liked - a.liked || a.passed - b.passed);
}

function traitOf({
  rated,
  liked,
  passes,
  positive,
}: {
  rated: Rated[];
  liked: Rated[];
  passes: number;
  positive: [string, number][];
}): string {
  const isExperienced = rated.length >= 10;
  const average = rated.reduce((sum, entry) => sum + scoreOf(entry.action), 0) / rated.length;
  if (isExperienced && average <= 2.5) return 'Hard-to-Please';
  if (isExperienced && average >= 4.3) return 'Big-Hearted';
  const old = liked.filter(({ year }) => year && year < 1990).length;
  if (liked.length >= 5 && old / liked.length >= 0.4) return 'Old-School';
  if (isExperienced && passes >= rated.length * 3) return 'Picky';
  const total = positive.reduce((sum, [, points]) => sum + points, 0);
  if (positive.length >= 6 && positive[0][1] / total < 0.25) return 'Wandering';
  return 'Devoted';
}

/** The whole card in words, for screen readers and link previews. */
export function describeCard(card: TasteCard): string {
  const facts = [
    `${card.trait} ${card.character}`,
    card.genres.length > 0 && `Favorite genres: ${card.genres.map((genre) => genre.name).join(', ')}`,
    `${card.seen} movies seen`,
    card.decade !== null && `Loves the ${card.decade}s`,
    card.director && `${card.director} fan`,
    card.loved.length > 0 && `Loved: ${card.loved.map((movie) => movie.title).join(', ')}`,
  ];
  return `${facts.filter(Boolean).join('. ')}.`;
}

/** Checks a stored card before it is shown to anyone. */
export function isTasteCard(value: unknown): value is TasteCard {
  if (typeof value !== 'object' || value === null) return false;
  const card = value as Record<string, unknown>;
  const isText = (text: unknown, max = MAX_TEXT) => typeof text === 'string' && text.length > 0 && text.length <= max;
  const isCount = (number: unknown) => Number.isInteger(number) && (number as number) >= 0;
  return (
    card.v === 1 &&
    (card.name === null || isText(card.name, MAX_CARD_NAME)) &&
    isText(card.trait) &&
    isText(card.character) &&
    FINISHES.some(({ finish }) => finish === card.finish) &&
    isCount(card.seen) &&
    (card.decade === null || isCount(card.decade)) &&
    (card.director === null || isText(card.director)) &&
    Array.isArray(card.genres) &&
    card.genres.length <= MAX_GENRES &&
    card.genres.every((genre) => isText(genre?.name) && typeof genre.share === 'number' && genre.share > 0 && genre.share <= 1) &&
    Array.isArray(card.loved) &&
    card.loved.length <= 3 &&
    card.loved.every((movie) => isText(movie?.title) && (movie.posterUrl === null || (isText(movie.posterUrl) && isPoster(movie.posterUrl))))
  );
}
