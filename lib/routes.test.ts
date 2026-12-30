import { describe, expect, it } from 'vitest';
import { authRedirect, currentTab, isProtectedPath, moviePath, parseOrigin, pathAfterLogin } from './routes';

describe('isProtectedPath', () => {
  it.each(['/swipe', '/for-you', '/group', '/library', '/movie/12', '/profile', '/onboarding'])('is true for %s', (path) =>
    expect(isProtectedPath(path)).toBe(true)
  );
  it.each(['/', '/login', '/r/abc', '/t/abc', '/t/abc/image', '/privacy', '/swiper', '/api/actions'])('is false for %s', (path) =>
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
  it('shows the landing page unless there is an error from an email link', () => {
    expect(authRedirect('/', '', false)).toBeNull();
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

describe('moviePath and parseOrigin', () => {
  it.each([
    ['swipe', undefined, '/swipe'],
    ['for-you', undefined, '/for-you'],
    ['library', 'want', '/library?list=want'],
    ['library', 'seen', '/library?list=seen'],
    ['library', 'loved', '/library?list=loved'],
  ] as const)('comes back from a movie opened in %s %s', (origin, list, path) => {
    const query = Object.fromEntries(new URL(moviePath(5, origin, list), 'https://filmmoo.test').searchParams);
    expect(parseOrigin(query.from, query.list)).toEqual({ origin, path });
  });
  it('opens the movie itself', () => expect(moviePath(5, 'library', 'seen')).toBe('/movie/5?from=library&list=seen'));
  it('falls back to the whole library for a list that does not exist', () => {
    for (const list of ['nope', undefined, ['seen', 'want']]) {
      expect(parseOrigin('library', list)).toEqual({ origin: 'library', path: '/library' });
    }
  });
  it.each([undefined, '', 'https://evil.test', '//evil.test', '/profile', ['library', 'swipe']])(
    'goes to the deck for %j',
    (from) => expect(parseOrigin(from, 'seen')).toEqual({ origin: 'swipe', path: '/swipe' })
  );
});
