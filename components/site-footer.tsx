import Image from 'next/image';
import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="border-t border-ink/10 px-6 py-6 text-muted">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 text-sm leading-relaxed md:flex-row md:items-center md:justify-between">
        <div className="max-w-2xl space-y-3">
          <a
            href="https://www.themoviedb.org/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center opacity-90 transition-opacity hover:opacity-100"
            aria-label="The Movie Database"
          >
            <Image src="/tmdb-logo.svg" alt="TMDB" width={137} height={18} />
          </a>
          <p>
            This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming data by{' '}
            <a
              href="https://www.justwatch.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center font-semibold text-ink underline underline-offset-4"
            >
              JustWatch
            </a>
            .
          </p>
        </div>

        <nav aria-label="Legal" className="-mx-3 flex shrink-0">
          <Link href="/privacy" className="flex min-h-11 items-center px-3 hover:text-ink">
            Privacy
          </Link>
          <Link href="/terms" className="flex min-h-11 items-center px-3 hover:text-ink">
            Terms
          </Link>
        </nav>
      </div>
    </footer>
  );
}
