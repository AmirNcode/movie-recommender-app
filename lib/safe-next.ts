/**
 * Returns `next` if it is a path on this site, otherwise `/`.
 *
 * Resolves it the way a browser would instead of checking prefixes: browsers
 * read `/\evil.com` and `/<tab>/evil.com` as `//evil.com`, another site.
 */
export function getSafeNext(next: string | null): string {
  if (!next?.startsWith('/')) return '/';
  const base = 'http://same-site.invalid';
  try {
    return new URL(next, base).origin === base ? next : '/';
  } catch {
    return '/';
  }
}
