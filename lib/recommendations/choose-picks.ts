export type Candidate = {
  tmdbId: number;
  title: string;
  year: number | null;
  genre: string | null;
  synopsis: string | null;
};

export type ChosenPick = { tmdbId: number; reason: string; influenceIds?: number[]; ranked?: boolean };

export const PICKS_PER_DAY = 5;
export const MAX_REASON = 160;

function shorten(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= MAX_REASON) return clean;
  const cut = clean.slice(0, MAX_REASON - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${lastSpace > 0 ? cut.slice(0, lastSpace) : cut}…`;
}

/**
 * Turns the AI's answer into five picks that can be trusted: only movies it was
 * offered, none twice, and always a reason. Gaps are filled from `candidates`,
 * closest first. `anchors` are titles the person likes.
 */
export function choosePicks(
  answer: unknown,
  candidates: Candidate[],
  anchors: string[],
  influences?: { tmdbId: number; title: string; genre: string }[]
): ChosenPick[] {
  const allowedIds = influences?.map((movie) => movie.tmdbId);
  const named = anchors.slice(0, 2);
  const simpleReason = shorten(named.length ? `A close match to ${named.join(' and ')}.` : 'A close match to your taste.');

  const offered = new Set(candidates.map((candidate) => candidate.tmdbId));
  const chosen = new Map<number, string>();

  const sources = new Map<number, number[]>();
  const listed = (answer as { picks?: unknown } | null)?.picks;
  for (const item of Array.isArray(listed) ? listed : []) {
    if (chosen.size === PICKS_PER_DAY) break;
    const { tmdbId, reason } = (item ?? {}) as { tmdbId?: unknown; reason?: unknown };
    if (typeof tmdbId !== 'number' || !offered.has(tmdbId) || chosen.has(tmdbId)) continue;
    if (allowedIds && typeof reason === 'string' && reason.trim()) {
      const ids: unknown = item.influenceIds;
      const valid = Array.isArray(ids) ? ids.filter((id): id is number => allowedIds.includes(id)) : [];
      sources.set(tmdbId, [...new Set(valid)].slice(0, 3));
    }
    chosen.set(tmdbId, (typeof reason === 'string' && shorten(reason)) || simpleReason);
  }

  for (const { tmdbId } of candidates) {
    if (chosen.size === PICKS_PER_DAY) break;
    if (!chosen.has(tmdbId)) chosen.set(tmdbId, simpleReason);
  }

  return [...chosen].map(([tmdbId, reason]) => {
    if (!allowedIds) return { tmdbId, reason };
    const credited = sources.get(tmdbId);
    if (credited) return { tmdbId, reason, ranked: true, influenceIds: credited };

    // Ground local explanations in the genre overlap for this specific pick.
    const genres = candidates.find((movie) => movie.tmdbId === tmdbId)?.genre?.split(', ') ?? [];
    const similar = (influences ?? []).map((movie) => ({
      movie,
      shared: genres.filter((genre) => movie.genre.split(', ').includes(genre)),
    })).filter((match) => match.shared.length).sort((a, b) => b.shared.length - a.shared.length);
    const best = similar[0];
    if (!best) return { tmdbId, reason, ranked: false, influenceIds: allowedIds.slice(0, 2) };
    const shared = best.shared.slice(0, 2);
    const matches = similar.filter(({ shared: list }) => shared.every((genre) => list.includes(genre))).slice(0, 2);
    const titles = matches.map(({ movie }) => movie.title).join(' and ');
    return {
      tmdbId,
      reason: shorten('Shares ' + shared.join(' and ').toLowerCase() + ' with ' + titles + '.'),
      ranked: false,
      influenceIds: matches.map(({ movie }) => movie.tmdbId),
    };
  });
}
