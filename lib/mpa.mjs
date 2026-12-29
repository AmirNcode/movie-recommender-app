export const MPA_RATINGS = ['G', 'PG', 'PG-13', 'R', 'NC-17'];

/** Prefer the stricter certificate when US releases differ.
 * @param {{ iso_3166_1: string, release_dates: { certification: string }[] }[] | undefined} results
 */
export function usRating(results) {
  const releases = results?.find((entry) => entry.iso_3166_1 === 'US')?.release_dates ?? [];
  return MPA_RATINGS.findLast((rating) => releases.some((release) => release.certification === rating)) ?? null;
}
