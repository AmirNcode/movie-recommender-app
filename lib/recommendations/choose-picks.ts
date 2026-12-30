import { fillVaried, genresOf } from './variety';

export type Candidate = {
  tmdbId: number;
  title: string;
  year: number | null;
  genre: string | null;
  synopsis: string | null;
};

/** Not close to anything the person likes, but different. */
export type Popular = Pick<Candidate, 'tmdbId' | 'title' | 'genre'>;

export type ChosenPick = { tmdbId: number; reason: string; influenceIds?: number[]; ranked?: boolean };

export const PICKS_PER_DAY = 5;
export const MAX_REASON = 160;
const DIFFERENT_REASON = 'Something different from your usual picks.';
const POPULAR_REASON = 'A popular pick for something different.';

function shorten(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= MAX_REASON) return clean;
  const cut = clean.slice(0, MAX_REASON - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${lastSpace > 0 ? cut.slice(0, lastSpace) : cut}…`;
}

/**
 * Turns the AI's answer into five picks that can be trusted: only movies it was
 * offered, none twice, none alike (see `fits`), and always a reason. Gaps are
 * filled from `candidates`, closest first, and from `popular` before two would
 * have the same main genre. `anchors` are titles the person likes.
 */
export function choosePicks(
  answer: unknown,
  candidates: Candidate[],
  anchors: string[],
  influences?: { tmdbId: number; title: string; genre: string }[],
  {
    offered = new Set(candidates.map((candidate) => candidate.tmdbId)),
    avoid,
    popular = [],
  }: { offered?: ReadonlySet<number>; avoid?: ReadonlySet<string>; popular?: Popular[] } = {}
): ChosenPick[] {
  const allowedIds = influences?.map((movie) => movie.tmdbId);
  const named = anchors.slice(0, 2);
  const simpleReason = shorten(named.length ? `A close match to ${named.join(' and ')}.` : 'A close match to your taste.');

  const byId = new Map(candidates.map((candidate) => [candidate.tmdbId, candidate]));
  const answered = new Map<number, string>();

  const sources = new Map<number, number[]>();
  const listed = (answer as { picks?: unknown } | null)?.picks;
  for (const item of Array.isArray(listed) ? listed : []) {
    const { tmdbId, reason } = (item ?? {}) as { tmdbId?: unknown; reason?: unknown };
    if (typeof tmdbId !== 'number' || !offered.has(tmdbId) || answered.has(tmdbId)) continue;
    if (allowedIds && typeof reason === 'string' && reason.trim()) {
      const ids: unknown = item.influenceIds;
      const valid = Array.isArray(ids) ? ids.filter((id): id is number => allowedIds.includes(id)) : [];
      sources.set(tmdbId, [...new Set(valid)].slice(0, 3));
    }
    answered.set(tmdbId, (typeof reason === 'string' && shorten(reason)) || simpleReason);
  }

  // The AI's movies come first, but only those that differ enough.
  const suggested = [...answered.keys()].flatMap((id) => byId.get(id) ?? []);
  const chosen = fillVaried<Popular>([], suggested, PICKS_PER_DAY, avoid, 0);
  const close = fillVaried(chosen, candidates, PICKS_PER_DAY, avoid, 1);
  return fillVaried(close, [...candidates, ...popular], PICKS_PER_DAY, avoid).map(({ tmdbId, genre }) => {
    if (!byId.has(tmdbId)) return { tmdbId, reason: POPULAR_REASON };
    const reason = answered.get(tmdbId) ?? simpleReason;
    if (!allowedIds) return { tmdbId, reason };
    const credited = sources.get(tmdbId);
    if (credited) return { tmdbId, reason, ranked: true, influenceIds: credited };

    // Ground local explanations in the genre overlap for this specific pick.
    const genres = genresOf(genre);
    const similar = (influences ?? []).map((movie) => ({
      movie,
      shared: genres.filter((name) => genresOf(movie.genre).includes(name)),
    })).filter((match) => match.shared.length).sort((a, b) => b.shared.length - a.shared.length);
    const best = similar[0];
    if (!best) return { tmdbId, reason: answered.has(tmdbId) ? reason : DIFFERENT_REASON, ranked: false, influenceIds: [] };
    const shared = best.shared.slice(0, 2);
    const matches = similar.filter(({ shared: list }) => shared.every((name) => list.includes(name))).slice(0, 2);
    const titles = matches.map(({ movie }) => movie.title).join(' and ');
    return {
      tmdbId,
      reason: shorten('Shares ' + shared.join(' and ').toLowerCase() + ' with ' + titles + '.'),
      ranked: false,
      influenceIds: matches.map(({ movie }) => movie.tmdbId),
    };
  });
}
