export type Candidate = {
  tmdbId: number;
  title: string;
  year: number | null;
  genre: string | null;
  synopsis: string | null;
};

export type ChosenPick = { tmdbId: number; reason: string };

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
export function choosePicks(answer: unknown, candidates: Candidate[], anchors: string[]): ChosenPick[] {
  const named = anchors.slice(0, 2);
  const simpleReason = shorten(named.length ? `A close match to ${named.join(' and ')}.` : 'A close match to your taste.');

  const offered = new Set(candidates.map((candidate) => candidate.tmdbId));
  const chosen = new Map<number, string>();

  const listed = (answer as { picks?: unknown } | null)?.picks;
  for (const item of Array.isArray(listed) ? listed : []) {
    if (chosen.size === PICKS_PER_DAY) break;
    const { tmdbId, reason } = (item ?? {}) as { tmdbId?: unknown; reason?: unknown };
    if (typeof tmdbId !== 'number' || !offered.has(tmdbId) || chosen.has(tmdbId)) continue;
    chosen.set(tmdbId, (typeof reason === 'string' && shorten(reason)) || simpleReason);
  }

  for (const { tmdbId } of candidates) {
    if (chosen.size === PICKS_PER_DAY) break;
    if (!chosen.has(tmdbId)) chosen.set(tmdbId, simpleReason);
  }

  return [...chosen].map(([tmdbId, reason]) => ({ tmdbId, reason }));
}
