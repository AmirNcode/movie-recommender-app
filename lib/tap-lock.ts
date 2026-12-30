const LOCK_MS = 300;
let lockedUntil = 0;

/**
 * Call after a choice, so that a double tap does not also decide on the next
 * movie. Shared by all screens, because the choice may open another one.
 */
export function lockTaps(): void {
  lockedUntil = performance.now() + LOCK_MS;
}

export const areTapsLocked = (): boolean => performance.now() < lockedUntil;
