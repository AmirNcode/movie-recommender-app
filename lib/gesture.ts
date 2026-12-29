export type Direction = 'left' | 'right' | 'up';

/** How far a drag must go to count, in pixels. */
export const COMMIT_PX = 90;
const FLICK_PX = 30;
/** Pixels per second. */
const FLICK_SPEED = 500;

/** Where a card is heading. Sideways wins a tie, and down means nothing. */
export function dragDirection(dx: number, dy: number, allowed: ReadonlySet<Direction>): Direction | null {
  if (Math.abs(dy) > Math.abs(dx)) {
    if (dy > 0) return null;
    if (allowed.has('up')) return 'up';
  }
  if (dx === 0) return null;
  const sideways = dx > 0 ? 'right' : 'left';
  return allowed.has(sideways) ? sideways : null;
}

/** What letting go of a card means: far enough, or a quick flick. Null returns the card. */
export function resolveSwipe(
  { dx, dy, vx, vy }: { dx: number; dy: number; vx: number; vy: number },
  allowed: ReadonlySet<Direction>
): Direction | null {
  const direction = dragDirection(dx, dy, allowed);
  if (!direction) return null;
  const [distance, speed] = direction === 'up' ? [-dy, -vy] : direction === 'right' ? [dx, vx] : [-dx, -vx];
  return distance > COMMIT_PX || (distance >= FLICK_PX && speed >= FLICK_SPEED) ? direction : null;
}
