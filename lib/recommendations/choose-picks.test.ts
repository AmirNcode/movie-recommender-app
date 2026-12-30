import { describe, expect, it } from 'vitest';
import { choosePicks, type Candidate } from './choose-picks';

const GENRES = ['Drama', 'Comedy', 'Crime', 'Horror', 'War', 'Music'];
/** Closest first. The main genre repeats every six movies. */
const candidates: Candidate[] = Array.from({ length: 30 }, (_, i) => ({
  tmdbId: i + 1,
  // Not 1 to 30, which would read as parts of one series.
  title: `Movie ${101 + i}`,
  year: 2000 + i,
  genre: GENRES[i % GENRES.length],
  synopsis: 'A story.',
}));
const anchors = ['Heat', 'Alien', 'Up'];
const answer = (...ids: unknown[]) => ({ picks: ids.map((tmdbId) => ({ tmdbId, reason: `Because ${tmdbId}` })) });
const ids = (picks: { tmdbId: number }[]) => picks.map((pick) => pick.tmdbId);

describe('choosePicks', () => {
  it('keeps a good answer as it is', () => {
    const picks = choosePicks(answer(9, 1, 28, 14, 6), candidates, anchors);
    expect(ids(picks)).toEqual([9, 1, 28, 14, 6]);
    expect(picks[0].reason).toBe('Because 9');
  });

  it('drops repeats and movies that were not offered, then fills up with the closest', () => {
    const picks = choosePicks(answer(1, 1, 999, 2), candidates, anchors);
    expect(ids(picks)).toEqual([1, 2, 3, 4, 5]);
    expect(picks.map((pick) => pick.reason)).toEqual([
      'Because 1',
      'Because 2',
      ...Array(3).fill('A close match to Heat and Alien.'),
    ]);
  });

  it('replaces an answer that is all alike, keeping its first movie', () => {
    // 1, 7, 13, 19 and 25 are all dramas.
    expect(ids(choosePicks(answer(7, 1, 13, 19, 25), candidates, anchors))).toEqual([7, 2, 3, 4, 5]);
  });

  it('goes by closeness, not by the AI, once the rule has to loosen', () => {
    const dramas = candidates.map((movie) => ({ ...movie, genre: 'Drama' }));
    expect(ids(choosePicks(answer(9, 3, 27, 14, 6), dramas, anchors))).toEqual([9, 1, 2, 3, 4]);
  });

  it('only takes movies the AI was offered, but fills up from all', () => {
    const offered = new Set([1, 2, 3]);
    expect(ids(choosePicks(answer(3, 30), candidates, anchors, undefined, { offered }))).toEqual([3, 1, 2, 4, 5]);
  });

  it('leaves out a genre the person keeps rejecting', () => {
    expect(ids(choosePicks(null, candidates, anchors, undefined, { avoid: new Set(['Comedy']) }))).toEqual([1, 3, 4, 5, 6]);
  });

  it('takes popular movies before it gives two of one genre', () => {
    const action = candidates.slice(0, 6).map((movie) => ({ ...movie, genre: 'Action' }));
    const popular = ['Action', 'Comedy', 'Crime', 'Horror', 'War'].map((genre, i) => ({ tmdbId: 101 + i, title: `Hit ${101 + i}`, genre }));
    const picks = choosePicks(answer(1, 2, 3, 4, 5), action, anchors, undefined, { popular });
    expect(ids(picks)).toEqual([1, 102, 103, 104, 105]);
    expect(picks[1].reason).toBe('A popular pick for something different.');
    // Close matches that differ enough still come first.
    expect(ids(choosePicks(null, candidates, anchors, undefined, { popular }))).toEqual([1, 2, 3, 4, 5]);
  });

  it('never gives more than five', () => {
    expect(ids(choosePicks(answer(6, 7, 8, 9, 10, 11, 12), candidates, anchors))).toEqual([6, 7, 8, 9, 10]);
  });

  it.each([
    ['nothing', null],
    ['a string', 'Heat'],
    ['picks that are not a list', { picks: 'x' }],
    ['a list of nonsense', { picks: [null, 3, { tmdbId: '4', reason: 'x' }] }],
  ])('uses the five closest when the answer is %s', (_, bad) => {
    expect(ids(choosePicks(bad, candidates, anchors))).toEqual([1, 2, 3, 4, 5]);
  });

  it('cuts a long reason at a word', () => {
    const long = 'wonderful '.repeat(40);
    const [pick] = choosePicks({ picks: [{ tmdbId: 1, reason: long }] }, candidates, anchors);
    expect(pick.reason.length).toBeLessThanOrEqual(160);
    expect(pick.reason).toMatch(/^(wonderful )+wonderful…$/);
  });

  it('gives a simple reason when there is none', () => {
    const empty = { picks: [{ tmdbId: 1, reason: '  ' }, { tmdbId: 2 }] };
    expect(choosePicks(empty, candidates, anchors)[0].reason).toBe('A close match to Heat and Alien.');
    expect(choosePicks(empty, candidates, anchors)[1]).toEqual({ tmdbId: 2, reason: 'A close match to Heat and Alien.' });
    expect(choosePicks(empty, candidates, ['Heat'])[0].reason).toBe('A close match to Heat.');
    expect(choosePicks(empty, candidates, [])[0].reason).toBe('A close match to your taste.');
  });

  it('keeps the simple reason short when titles are long', () => {
    const [pick] = choosePicks(null, candidates, ['a '.repeat(150).trim(), 'b']);
    expect(pick.reason.length).toBeLessThanOrEqual(160);
  });

  it('gives fewer when fewer were offered', () => {
    expect(ids(choosePicks(null, candidates.slice(0, 3), anchors))).toEqual([1, 2, 3]);
  });
});

it('only credits positive movies and distinguishes local matches from model picks', () => {
  const [first, second] = choosePicks({
    picks: [{ tmdbId: 2, reason: 'Like Alien', influenceIds: [90, 90, 999, 91] }],
  }, candidates, anchors, anchors.map((title, i) => ({ title, tmdbId: 90 + i, genre: 'Drama' })));
  // 2 is a comedy and 1, the closest, a drama like everything they loved.
  expect(first).toMatchObject({ ranked: true, influenceIds: [90, 91] });
  expect(second).toMatchObject({ ranked: false, influenceIds: [90, 91] });
});

it('does not call a movie a close match when it shares nothing with what they like', () => {
  const picks = choosePicks(null, candidates, anchors, [{ title: 'Heat', tmdbId: 90, genre: 'Drama' }]);
  expect(picks[0].reason).toBe('Shares drama with Heat.');
  const unexplained = { picks: [{ tmdbId: 2, reason: ' ', influenceIds: [90] }] };
  expect(choosePicks(unexplained, candidates, anchors, [{ title: 'Heat', tmdbId: 90, genre: 'Drama' }])[0]).toEqual(picks[1]);
  expect(picks[1]).toEqual({
    tmdbId: 2,
    reason: 'Something different from your usual picks.',
    ranked: false,
    influenceIds: [],
  });
});
