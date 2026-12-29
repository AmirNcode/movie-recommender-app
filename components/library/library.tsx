'use client';
import { createContext, useContext, useState, useEffect, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CircleUserRound } from 'lucide-react';
import { useDeck } from '@/components/deck-provider';
import { useOutbox } from '@/components/outbox-provider';
import { PosterGrid } from '@/components/ui/poster-grid';
import { EntrySheet } from './entry-sheet';
import { isLibraryList } from '@/lib/library-query';
import type { LibraryEntry, LibraryPage, LibraryList } from '@/types/shelf';
import { verdict } from '@/lib/ratings';
import type { Rating } from '@/types/cards';

const lists = ['want', 'seen', 'loved'] as const;
const labels = { want: 'Want to watch', seen: 'Seen', loved: 'Loved' };
const empty = {
  want: 'Movies you want to watch go here.',
  seen: "Movies you've seen and rated go here.",
  loved: 'Your favorites go here.',
};
const Cache = createContext<Map<string, LibraryPage> | null>(null);
export function LibraryProvider({ children }: { children: ReactNode }) {
  const [cache] = useState(() => new Map<string, LibraryPage>());
  return <Cache.Provider value={cache}>{children}</Cache.Provider>;
}
export function Library() {
  const param = useSearchParams().get('list');
  const list = isLibraryList(param) ? param : 'want';
  const [search, setSearch] = useState('');
  const [q, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  return (
    <main className="mx-auto w-full max-w-xl space-y-5 px-4 pt-[calc(env(safe-area-inset-top)+20px)] pb-6 lg:max-w-none lg:px-10">
      <header className="flex items-center justify-between">
        <h1 className="font-title text-5xl">Library</h1>
        <Link className="grid size-12 lg:hidden place-items-center" aria-label="Profile" href="/profile">
          <CircleUserRound size={30} />
        </Link>
      </header>
      <input
        type="search"
        placeholder="Search this list"
        aria-label="Search this list"
        maxLength={100}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="min-h-12 w-full rounded-button bg-surface px-4"
      />
      <Results key={list + ':' + q} list={list} q={q} clear={() => setSearch('')} />
    </main>
  );
}
function Results({ list, q, clear }: { list: LibraryList; q: string; clear: () => void }) {
  const cache = useContext(Cache)!;
  const key = list + ':' + q;
  const [page, setPage] = useState(() => cache.get(key));
  const [entry, select] = useState<LibraryEntry | null>(null);
  const [failed, fail] = useState(false);
  const [revision, refresh] = useState(0);
  const sentinel = useRef<HTMLDivElement>(null);
  const { act, forget } = useDeck();
  const { state } = useOutbox();
  useEffect(() => {
    // A failed write must not block reading the saved list.
    let active = true;
    let observer: IntersectionObserver | undefined;
    const previous = cache.get(key);
    async function load(result?: LibraryPage) {
      do {
        const params = new URLSearchParams({ list, q });
        const cursor: LibraryPage['next'] = result?.next ?? null;
        if (cursor) {
          params.set('beforeAt', cursor.at);
          params.set('beforeId', String(cursor.id));
        }
        const response = await fetch('/api/library?' + params, { signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw Error();
        const batch: LibraryPage = await response.json();
        if (!active) return;
        result = { ...batch, items: [...(result?.items ?? []), ...batch.items] };
        if (!result.next || result.items.length >= (previous?.items.length ?? 0)) {
          if (cache.size >= 12 && !cache.has(key)) cache.delete(cache.keys().next().value!);
          cache.set(key, result);
          fail(false);
          setPage(result);
          if (result.next && sentinel.current) {
            observer = new IntersectionObserver(
              (rows) => {
                if (rows.some((r) => r.isIntersecting)) {
                  observer?.disconnect();
                  void load(result).catch(() => {
                    if (active) fail(true);
                  });
                }
              },
              { rootMargin: '400px' },
            );
            observer.observe(sentinel.current);
          }
          return;
        }
      } while (result.next);
    }
    // Give a pending save a moment to finish before reading an older snapshot.
    const timer = setTimeout(
      () => {
        void load().catch(() => {
          if (active) fail(true);
        });
      },
      state.waiting ? 500 : 0,
    );
    return () => {
      clearTimeout(timer);
      active = false;
      observer?.disconnect();
    };
  }, [cache, key, list, q, revision, state.waiting]);
  function change(rating: Rating | null) {
    if (!entry || !page) return;
    if (rating) act(entry, rating);
    else if (list === 'want') act(entry, 'not_interested');
    else forget(entry);
    const items = page.items.flatMap((item) =>
      item.tmdbId !== entry.tmdbId
        ? [item]
        : rating && list !== 'want' && (list === 'seen' || verdict(rating) === 'loved')
          ? [{ ...item, rating }]
          : [],
    );
    cache.clear();
    setPage({ ...page, items });
    select(null);
  }
  return (
    <>
      <nav className="flex gap-1 rounded-button bg-surface p-1">
        {lists.map((id) => (
          <Link
            key={id}
            href={'/library?list=' + id}
            aria-current={id === list ? 'page' : undefined}
            className="grid min-h-12 flex-auto place-items-center rounded-poster px-1 text-center text-sm font-bold aria-[current=page]:bg-ink aria-[current=page]:text-ground"
          >
            {labels[id]} {page?.counts[id]}
          </Link>
        ))}
      </nav>
      {state.waiting > 0 && (
        <p role="status" className="text-muted">
          Unsaved changes may not appear yet.
        </p>
      )}
      {page && <PosterGrid items={page.items} select={select} />}
      {failed ? (
        <button
          className="min-h-12"
          onClick={() => {
            fail(false);
            refresh((n) => n + 1);
          }}
        >
          Library unavailable. Try again
        </button>
      ) : !page ? (
        <p role="status">Loading movies…</p>
      ) : (
        !page.items.length && (
          <div className="py-12 text-center">
            <p className="mb-5 text-xl">{q ? 'No results' : empty[list]}</p>
            {q ? (
              <button className="min-h-12 px-4" onClick={clear}>
                Clear search
              </button>
            ) : (
              <Link className="inline-block rounded-button bg-red px-6 py-3" href="/swipe">
                Swipe
              </Link>
            )}
          </div>
        )
      )}
      <div ref={sentinel} />
      {entry && <EntrySheet entry={entry} close={() => select(null)} change={change} />}
    </>
  );
}
