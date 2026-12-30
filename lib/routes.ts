import { isLibraryList } from '@/lib/library-query';
import { getSafeNext } from '@/lib/safe-next';
import type { LibraryList } from '@/types/shelf';

/** Where signed-in people land. */
export const HOME_PATH = '/swipe';

export const TABS = [
  { href: '/swipe', label: 'Swipe' },
  { href: '/for-you', label: 'For you' },
  { href: '/group', label: 'Group' },
  { href: '/library', label: 'Library' },
] as const;

export type TabPath = (typeof TABS)[number]['href'];

const PROTECTED = [...TABS.map((tab) => tab.href), '/movie', '/profile', '/onboarding'];

function isWithin(pathname: string, parent: string): boolean {
  return pathname === parent || pathname.startsWith(`${parent}/`);
}

/** Whether the page is only for people who are signed in. */
export function isProtectedPath(pathname: string): boolean {
  return PROTECTED.some((path) => isWithin(pathname, path));
}

export function currentTab(pathname: string): TabPath | null {
  return TABS.find((tab) => isWithin(pathname, tab.href))?.href ?? null;
}

/** Where to send this visitor instead, or null when they may stay. */
export function authRedirect(pathname: string, search: string, signedIn: boolean): string | null {
  if (signedIn) return pathname === '/' || pathname === '/login' || pathname === '/signup' ? HOME_PATH : null;
  if (isProtectedPath(pathname)) return `/login?${new URLSearchParams({ next: pathname + search })}`;
  if (pathname === '/' && new URLSearchParams(search).has('error')) return `/login${search}`;
  return null;
}

/** A `next` value from the address bar, as a page to open once signed in. */
export function pathAfterLogin(next: string | null): string {
  const path = getSafeNext(next);
  return path === '/' ? HOME_PATH : path;
}

/** The screen a movie was opened from, to go back to after a choice. */
export type MovieOrigin = 'swipe' | 'for-you' | 'library';

export function moviePath(tmdbId: number, origin: MovieOrigin, list?: LibraryList): string {
  return `/movie/${tmdbId}?${new URLSearchParams({ from: origin, ...(list && { list }) })}`;
}

/** Reads what `moviePath` wrote. Anything else goes to the deck, never to an address from the query. */
export function parseOrigin(from: unknown, list: unknown): { origin: MovieOrigin; path: string } {
  if (from === 'for-you') return { origin: from, path: '/for-you' };
  if (from === 'library') return { origin: from, path: isLibraryList(list) ? `/library?list=${list}` : '/library' };
  return { origin: 'swipe', path: HOME_PATH };
}
