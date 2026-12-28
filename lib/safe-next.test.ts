import { describe, expect, it } from 'vitest';
import { getSafeNext } from './safe-next';

describe('getSafeNext', () => {
  it.each(['/', '/reset-password', '/onboarding', '/night?code=AB12&x=%2Fy#top'])('keeps %j', (next) => {
    expect(getSafeNext(next)).toBe(next);
  });

  it('returns the path the browser would end up on', () => {
    expect(getSafeNext('/x/../reset-password')).toBe('/reset-password');
  });

  it.each([
    null,
    '',
    'night',
    'javascript:alert(1)',
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    '//[',
    // Same origin when parsed, but the path alone reads as another site.
    '/.//evil.example',
    '/x/..//evil.example',
    '/%2e//evil.example',
  ])('replaces %j with the home page', (next) => {
    expect(getSafeNext(next)).toBe('/');
  });
});
