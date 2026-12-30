import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { areTapsLocked, lockTaps } from './tap-lock';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('ignores taps for a moment after a choice, and never before one', () => {
  expect(areTapsLocked()).toBe(false);
  lockTaps();
  vi.advanceTimersByTime(299);
  expect(areTapsLocked()).toBe(true);
  vi.advanceTimersByTime(1);
  expect(areTapsLocked()).toBe(false);
});
