import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const { countryFrom } = await import('./movie-extras');

describe('countryFrom', () => {
  it.each([
    ['en-CA,en;q=0.9', 'CA'],
    ['fr;q=0.9,fr-be;q=0.8', 'BE'],
    ['en', 'US'],
    ['zh-Hans-CN', 'US'],
    ['', 'US'],
    [null, 'US'],
  ])('reads %s as %s', (header, country) => {
    expect(countryFrom(header)).toBe(country);
  });
});
