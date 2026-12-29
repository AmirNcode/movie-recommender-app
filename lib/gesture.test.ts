import { describe, expect, it } from 'vitest';
import { dragDirection, resolveSwipe, type Direction } from './gesture';

const ALL = new Set<Direction>(['left', 'right', 'up']);
const TWO_WAY = new Set<Direction>(['left', 'right']);
const still = { dx: 0, dy: 0, vx: 0, vy: 0 };

describe('resolveSwipe', () => {
  it.each<[string, Partial<typeof still>, Direction | null]>([
    ['right past the line', { dx: 91 }, 'right'],
    ['right on the line', { dx: 90 }, null],
    ['left past the line', { dx: -91 }, 'left'],
    ['up past the line', { dy: -91 }, 'up'],
    ['down, however far', { dy: 200 }, null],
    ['mostly down', { dx: 100, dy: 200 }, null],
    ['a flick', { dx: 35, vx: 600 }, 'right'],
    ['a flick up', { dy: -35, vy: -600 }, 'up'],
    ['a flick that is too short', { dx: 20, vx: 900 }, null],
    ['a flick back towards the middle', { dx: 35, vx: -600 }, null],
    ['a tie', { dx: 100, dy: -100 }, 'right'],
  ])('%s', (_, drag, expected) => expect(resolveSwipe({ ...still, ...drag }, ALL)).toBe(expected));

  it('ignores up where it means nothing', () => {
    expect(resolveSwipe({ ...still, dy: -200 }, TWO_WAY)).toBeNull();
    expect(resolveSwipe({ ...still, dx: 100, dy: -120 }, TWO_WAY)).toBe('right');
  });
});

describe('dragDirection', () => {
  it('is where the card is heading, before it commits', () => {
    expect(dragDirection(30, -10, ALL)).toBe('right');
    expect(dragDirection(-10, -40, ALL)).toBe('up');
    expect(dragDirection(0, 0, ALL)).toBeNull();
  });
});
