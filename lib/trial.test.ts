import { it, expect } from 'vitest';
import { readTrial, saveTrial, clearTrial } from './trial';
it('stores trial choices for seven days and tolerates unavailable or corrupt storage', () => {
  let raw = '';
  const storage = {
    getItem: () => raw,
    setItem: (_: string, value: string) => {
      raw = value;
    },
    removeItem: () => {
      raw = '';
    },
  } as unknown as Storage;
  const rows = [{ opId: crypto.randomUUID(), tmdbId: 278, action: 'loved' as const }];
  saveTrial(storage, rows, 10);
  expect(readTrial(storage, 11)).toEqual(rows);
  expect(readTrial(storage, 10 + 7 * 86400000)).toEqual([]);
  raw = '{';
  expect(readTrial(storage, 11)).toEqual([]);
  saveTrial(null, rows, 0);
  clearTrial(null);
  expect(readTrial(null, 11)).toEqual([]);
});
