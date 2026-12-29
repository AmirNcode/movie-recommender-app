import { describe, expect, it } from 'vitest';
import { isAcceptableDate, localDate } from './local-date';

describe('localDate', () => {
  it('is the date on the device’s own calendar', () => {
    expect(localDate(new Date(2026, 0, 5, 0, 1))).toBe('2026-01-05');
    expect(localDate(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });
});

describe('isAcceptableDate', () => {
  const now = new Date('2026-12-28T12:00:00Z');
  it.each(['2026-12-27', '2026-12-28', '2026-12-29'])('accepts %s', (date) => {
    expect(isAcceptableDate(date, now)).toBe(true);
  });
  it.each(['2026-12-26', '2026-12-30', '2026-02-30', '2026-12-28T00:00:00Z', '', 'x'])('refuses "%s"', (date) => {
    expect(isAcceptableDate(date, now)).toBe(false);
  });
  it('refuses a date that does not exist, even close to today', () => {
    expect(isAcceptableDate('2026-02-29', new Date('2026-03-01T12:00:00Z'))).toBe(false);
  });
});
