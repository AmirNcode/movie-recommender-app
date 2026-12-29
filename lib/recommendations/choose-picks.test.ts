import { describe, expect, it } from 'vitest';
import { choosePicks, type Candidate } from './choose-picks';

const candidates: Candidate[] = Array.from({ length: 30 }, (_, i) => ({
  tmdbId: i + 1,
  title: `Movie ${i + 1}`,
  year: 2000 + i,
  genre: 'Drama',
  synopsis: 'A story.',
}));
const anchors = ['Heat', 'Alien', 'Up'];
const answer = (...ids: unknown[]) => ({ picks: ids.map((tmdbId) => ({ tmdbId, reason: `Because ${tmdbId}` })) });
const ids = (picks: { tmdbId: number }[]) => picks.map((pick) => pick.tmdbId);

describe('choosePicks', () => {
  it('keeps a good answer as it is', () => {
    const picks = choosePicks(answer(9, 3, 27, 14, 6), candidates, anchors);
    expect(ids(picks)).toEqual([9, 3, 27, 14, 6]);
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
  expect(first).toMatchObject({ ranked: true, influenceIds: [90, 91] });
  expect(second).toMatchObject({ ranked: false, influenceIds: [90, 91] });
});
