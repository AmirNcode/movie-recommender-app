import { describe, expect, it } from 'vitest';
import { authRedirect, currentTab, isProtectedPath, pathAfterLogin } from './routes';

describe('isProtectedPath', () => {
  it.each(['/swipe', '/for-you', '/group', '/library', '/movie/12', '/profile', '/onboarding'])('is true for %s', (path) =>
    expect(isProtectedPath(path)).toBe(true)
  );
  it.each(['/', '/login', '/r/abc', '/privacy', '/swiper', '/api/actions'])('is false for %s', (path) =>
    expect(isProtectedPath(path)).toBe(false)
  );
});

describe('authRedirect', () => {
  it('sends signed-out visitors to login, and back to the same address after', () => {
    expect(authRedirect('/library', '?list=seen', false)).toBe('/login?next=%2Flibrary%3Flist%3Dseen');
    expect(authRedirect('/movie/12', '', false)).toBe('/login?next=%2Fmovie%2F12');
  });
  it.each(['/login', '/signup', '/privacy', '/r/abc', '/reset-password'])('lets signed-out visitors open %s', (path) =>
    expect(authRedirect(path, '', false)).toBeNull()
  );
  it.each(['/', '/login', '/signup'])('sends signed-in visitors from %s to the deck', (path) =>
    expect(authRedirect(path, '', true)).toBe('/swipe')
  );
  it.each(['/swipe', '/library', '/reset-password', '/privacy'])('lets signed-in visitors open %s', (path) =>
    expect(authRedirect(path, '', true)).toBeNull()
  );
  it('sends signed-out visitors from / to login, keeping an error from an email link', () => {
    expect(authRedirect('/', '', false)).toBe('/login');
    expect(authRedirect('/', '?error=access_denied', false)).toBe('/login?error=access_denied');
  });
});

describe('pathAfterLogin', () => {
  it.each([null, '', '/', '//evil.example', 'https://evil.example'])('is the deck for %j', (next) =>
    expect(pathAfterLogin(next)).toBe('/swipe')
  );
  it('is the address the person came for', () => expect(pathAfterLogin('/library?list=seen')).toBe('/library?list=seen'));
});

describe('currentTab', () => {
  it.each([
    ['/swipe', '/swipe'],
    ['/library', '/library'],
    ['/group', '/group'],
    ['/movie/12', null],
    ['/swiper', null],
  ])('for %s is %s', (path, tab) => expect(currentTab(path)).toBe(tab));
});
