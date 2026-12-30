import { describe, expect, it } from 'vitest';
import { FAN, projectorFan } from './projector-fan';
import { TMDB_GENRES } from './tmdb-genres';

const names = TMDB_GENRES.map((genre) => genre.name).filter((name) => name !== 'TV Movie');
type Label = ReturnType<typeof projectorFan>[number]['label'];
const overlaps = (a: Label, b: Label) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The corners of a beam, and points along its sides and end. */
function outline({ beam }: ReturnType<typeof projectorFan>[number]) {
  return Array.from({ length: 21 }, (_, i) => i / 20).flatMap((t) => {
    const angle = beam.angle - FAN.spread + 2 * FAN.spread * t;
    return [
      [beam.angle - FAN.spread, beam.length * t],
      [beam.angle + FAN.spread, beam.length * t],
      [angle, beam.length],
    ].map(([a, r]) => ({ x: FAN.x + r * Math.sin(a), y: FAN.y - r * Math.cos(a) }));
  });
}

describe('projectorFan', () => {
  it('puts the favorite in the middle and the rest around it, strongest first', () => {
    const fan = projectorFan(['Drama', 'War', 'Music', 'Crime', 'Horror'].map((name) => ({ name, share: 1 })));
    expect([...fan].sort((a, b) => a.beam.angle - b.beam.angle).map((beam) => beam.name)).toEqual([
      'Crime',
      'War',
      'Drama',
      'Music',
      'Horror',
    ]);
  });

  it('gives a stronger genre a longer beam than a weaker one in the same place', () => {
    const length = (share: number) => projectorFan([{ name: 'War', share: 1 }, { name: 'Drama', share }])[1].beam.length;
    expect(length(0.9)).toBeGreaterThan(length(0.3));
  });

  it('keeps two-word names on two lines at the sides', () => {
    const fan = projectorFan([1, 2].map(() => ({ name: 'Science Fiction', share: 1 })));
    expect(fan.map((beam) => beam.label.lines)).toEqual([['Science Fiction'], ['Science', 'Fiction']]);
  });

  it.each([1, 2, 3, 4, 5])('keeps every name clear of the edges, the beams and each other, with %i', (count) => {
    for (const side of [0.2, 0.6, 1])
      for (const outer of [0.2, side])
        for (const name of names) {
          const shares = [1, side, side, outer, outer].slice(0, count);
          const fan = projectorFan(shares.map((share) => ({ name, share })));
          expect(fan).toHaveLength(count);
          for (const { label } of fan) {
            expect(label.x, name).toBeGreaterThanOrEqual(0);
            expect(label.x + label.width, name).toBeLessThanOrEqual(FAN.width);
            expect(label.y, name).toBeGreaterThanOrEqual(0);
            const inside = fan
              .flatMap(outline)
              .filter(
                (point) =>
                  point.x > label.x && point.x < label.x + label.width && point.y > label.y && point.y < label.y + label.height
              );
            expect(inside, name).toEqual([]);
            expect(fan.filter((other) => overlaps(label, other.label)), name).toHaveLength(1);
          }
        }
  });

  it('draws nothing without genres', () => {
    expect(projectorFan([])).toEqual([]);
  });
});
