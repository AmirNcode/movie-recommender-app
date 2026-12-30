import type { TasteProfile } from '@/lib/taste-profile';

type Varied = { tmdbId: number; title: string; genre: string | null };

/** 0 is the full rule. Each step gives up a little, and 3 only avoids repeats. */
export type Strictness = 0 | 1 | 2 | 3;

const NOTHING: ReadonlySet<string> = new Set();
const MIN_SERIES_LETTERS = 4;
const REJECTIONS = 3;

/** The genres of a movie as stored, main one first. */
export function genresOf(genre: string | null): string[] {
  return (genre ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name && name !== 'Unknown Genre');
}

function seriesName(title: string): string {
  const name = title
    .split(':')[0]
    .normalize('NFD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return name.replace(/ (part )?(\d{1,2}|i{1,3}|iv|vi{0,3}|ix|x)$/, '');
}

/**
 * A guess from the titles. We store no franchise, and TMDB has no single one
 * for films like Marvel's, so the genre rule has to catch the rest.
 */
export function isSameSeries(a: string, b: string): boolean {
  const [short, long] = [seriesName(a), seriesName(b)].sort((x, y) => x.length - y.length);
  if (short.replace(/ /g, '').length < MIN_SERIES_LETTERS) return false;
  return long === short || long.startsWith(`${short} `);
}

/** Whether a movie is different enough from the ones already chosen. */
export function fits(movie: Varied, chosen: Varied[], strictness: Strictness, avoid = NOTHING): boolean {
  if (chosen.some((other) => other.tmdbId === movie.tmdbId)) return false;
  if (strictness === 3) return true;

  const genres = genresOf(movie.genre);
  if (genres.some((genre) => avoid.has(genre))) return false;
  if (chosen.some((other) => isSameSeries(other.title, movie.title))) return false;

  const withSameLead = chosen.filter((other) => genresOf(other.genre)[0] === genres[0]).length;
  if (strictness === 2) return withSameLead < 2;

  const maxShared = strictness === 0 ? 1 : 2;
  return (
    withSameLead === 0 &&
    chosen.every((other) => genresOf(other.genre).filter((genre) => genres.includes(genre)).length <= maxShared)
  );
}

/** Adds the first movies that fit. Tries every movie before it loosens the rule, up to `loosest`. */
export function fillVaried<T extends Varied>(
  chosen: T[],
  ordered: T[],
  count: number,
  avoid = NOTHING,
  loosest: Strictness = 3
): T[] {
  const result = [...chosen];
  for (const strictness of ([0, 1, 2, 3] as const).slice(0, loosest + 1)) {
    for (const movie of ordered) {
      if (result.length >= count) return result;
      if (fits(movie, result, strictness, avoid)) result.push(movie);
    }
  }
  return result;
}

/** The first `count` movies with at most `perLead` of one main genre, topped up when that is too few. */
export function shortlist<T extends Varied>(ordered: T[], count: number, perLead: number): T[] {
  const leads = new Map<string | undefined, number>();
  const kept = ordered.filter((movie) => {
    const lead = genresOf(movie.genre)[0];
    const seen = leads.get(lead) ?? 0;
    leads.set(lead, seen + 1);
    return seen < perLead;
  });
  return [...new Set([...kept.slice(0, count), ...ordered])].slice(0, count);
}

/** Genres this person has turned down again and again, and never liked. */
export function rejectedGenres(profile: TasteProfile): Set<string> {
  const liked = new Set([...profile.loved, ...profile.watched, ...profile.wanted].flatMap((movie) => genresOf(movie.genre)));
  const rejections = new Map<string, number>();
  for (const genre of [...profile.disliked, ...profile.notInterested].flatMap((movie) => genresOf(movie.genre))) {
    rejections.set(genre, (rejections.get(genre) ?? 0) + 1);
  }
  return new Set([...rejections].filter(([genre, times]) => times >= REJECTIONS && !liked.has(genre)).map(([genre]) => genre));
}
