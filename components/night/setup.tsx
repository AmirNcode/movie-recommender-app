'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowRight, Check, Clapperboard, SlidersHorizontal } from 'lucide-react';
import { night } from '@/actions/movie-night';
import { FilterSheet } from '@/components/filter-sheet';
import { genreNamesForIds } from '@/lib/tmdb-genres';
import type { Filters, Rule } from '@/types/movie-night';

export const primary = 'flex min-h-14 w-full items-center justify-center gap-2 rounded-button bg-red px-4 font-bold disabled:opacity-50';
export const secondary = 'flex min-h-12 items-center justify-center gap-2 rounded-button bg-raised px-3 font-semibold disabled:opacity-50';
const input = 'mt-2 min-h-13 w-full rounded-button border border-muted/25 bg-surface px-4 text-ink placeholder:text-muted';

export function Nickname({ defaultValue }: { defaultValue: string }) {
  return (
    <label className="block font-semibold">Your nickname
      <input className={input} name="nickname" autoComplete="nickname" defaultValue={defaultValue} required maxLength={24} placeholder="What should we call you?" />
    </label>
  );
}

export function CodeEntry() {
  const router = useRouter();
  return (
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      const code = String(new FormData(event.currentTarget).get('code')).trim().toUpperCase();
      router.push('/join/' + encodeURIComponent(code));
    }}>
      <label className="block font-semibold">Have a code?
        <input name="code" className={input + ' font-bold tracking-[0.2em] uppercase'} required
          autoComplete="off" placeholder="Enter code" pattern="[a-zA-Z2-9]{6}" minLength={6} maxLength={6} />
      </label>
      <button className={secondary + ' w-full'}>Join with code <ArrowRight size={18} aria-hidden /></button>
    </form>
  );
}

export function NightSetup({ initial, resume, nickname }: { initial: Filters; resume: string | null; nickname: string }) {
  const router = useRouter();
  const [rule, setRule] = useState<Rule>('everyone');
  const [filters, setFilters] = useState(initial);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const summary = [...filters.ratings, ...genreNamesForIds(filters.genres)].join(' · ');

  return (
    <main className="mx-auto w-full max-w-md space-y-5 px-5 py-6">
      <header>
        <p className="flex items-center gap-2 text-sm font-semibold text-muted"><Clapperboard size={18} /> Filmmoo · Group</p>
        <h1 className="mt-2 font-title text-5xl">Movie Night</h1>
        <p className="mt-1 text-muted">Pick a movie with up to 9 friends. They only need your link and a nickname.</p>
      </header>
      {resume && <Link className={secondary} href={'/join/' + resume}>Return to room {resume} <ArrowRight size={18} /></Link>}
      <form className="space-y-5" onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        const nickname = String(new FormData(event.currentTarget).get('nickname'));
        try {
          const result = await night({ kind: 'create', nickname, rule, ...filters });
          if ('error' in result) setError(result.error);
          else if ('code' in result.view) {
            router.push('/join/' + result.view.code);
            return;
          }
        } catch { setError('Could not create a room. Try again.'); }
        setBusy(false);
      }}>
        <Nickname defaultValue={nickname} />
        <fieldset>
          <legend className="mb-2 font-semibold">How do you pick a winner?</legend>
          <div className="grid grid-cols-2 gap-2">
            {(['everyone','majority'] as const).map((option) => (
              <label key={option} className="cursor-pointer rounded-button border border-transparent bg-surface p-3 has-checked:border-ink has-checked:bg-raised has-focus-visible:outline-2">
                <input className="sr-only" type="radio" name="rule" checked={rule === option} onChange={() => setRule(option)} />
                <span className="flex items-center justify-between font-bold">{option === 'everyone' ? 'Everyone' : 'Majority'}
                  {rule === option && <Check size={18} aria-hidden />}
                </span>
                <span className="text-sm text-muted">{option === 'everyone' ? 'All must say yes' : 'More than half'}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <button type="button" onClick={() => setOpen(true)} className="flex min-h-16 w-full items-center gap-3 rounded-button bg-surface px-4 py-3 text-left">
          <SlidersHorizontal size={20} className="shrink-0" />
          <span className="min-w-0"><strong>Genres &amp; ratings</strong>
            <span className="block truncate text-sm text-muted">{summary || 'All movies, including unrated'}</span>
          </span>
        </button>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className={primary}>{busy ? 'Creating…' : 'Create room'} <ArrowRight size={18} /></button>
      </form>
      <FilterSheet roomOnly open={open} {...filters} onClose={() => setOpen(false)}
        onSaved={(genres, ratings) => { setFilters({ genres, ratings }); setOpen(false); }} />
      <div className="border-t border-muted/20 pt-4"><CodeEntry /></div>
    </main>
  );
}
