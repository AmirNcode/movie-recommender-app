/**
 * Returns `next` as a normalised path if it stays on this site, otherwise `/`.
 *
 * Resolves it the way a browser would instead of checking prefixes: browsers
 * read `/\evil.com` and `/<tab>/evil.com` as `//evil.com`, another site. A path
 * that only becomes `//evil.com` once resolved, like `/.//evil.com`, is refused
 * too, since anything that reads the path on its own would leave the site.
 */
export function getSafeNext(next: string | null): string {
  if (!next?.startsWith('/')) return '/';
  const base = 'http://same-site.invalid';
  try {
    const url = new URL(next, base);
    if (url.origin !== base || url.pathname.startsWith('//')) return '/';
    return url.pathname + url.search + url.hash;
  } catch {
    return '/';
  }
}
