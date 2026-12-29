'use client';

import { Check, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { setPreferences } from '@/actions/preferences';
import { Sheet } from '@/components/ui/sheet';
import { MPA_RATINGS } from '@/lib/mpa.mjs';
import { TMDB_GENRES } from '@/lib/tmdb-genres';

type Props = {
  genres: number[];
  ratings: string[];
  roomOnly?: boolean;
  /** Runs after the choice is saved. */
  onSaved: (genres: number[], ratings: string[]) => void;
};

export function FilterSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Filters">
      {/* A new form each time, so that a choice that was not saved is forgotten. */}
      <FilterForm key={String(open)} {...form} />
    </Sheet>
  );
}

function FilterForm({ genres, ratings, roomOnly, onSaved }: Props) {
  const [allowed, setAllowed] = useState(ratings);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set(genres));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(id: number) {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
  }

  async function save(ids: number[], certificates = allowed) {
    if (isSaving) return;
    if (roomOnly) {
      onSaved(ids, certificates);
      return;
    }
    setIsSaving(true);
    setError(null);
    const result = await setPreferences(ids, {}, certificates).catch(() => null);
    setIsSaving(false);
    if (result?.ok) onSaved(result.data.genres, result.data.ratings);
    else setError(result?.message ?? 'Your filters were not saved. Check your connection and try again.');
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save([...selected]);
      }}
    >
      <fieldset>
        <legend className="font-bold">US film ratings (MPA)</legend>
        <p className="mt-1 text-sm text-muted">Choose every rating you allow. Leave blank for all, including unrated movies.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {MPA_RATINGS.map((rating) => (
            <label key={rating} className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1 rounded-button bg-raised px-3 font-bold has-checked:bg-ink has-checked:text-ground has-focus-visible:outline-2">
              <input type="checkbox" className="sr-only" checked={allowed.includes(rating)}
                onChange={() => setAllowed(allowed.includes(rating) ? allowed.filter((r) => r !== rating) : [...allowed, rating])} />
              {allowed.includes(rating) && <Check aria-hidden size={15} />}
              {rating}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="mt-4 flex flex-wrap gap-2">
        <legend className="mb-2 font-bold">Genres <span className="font-normal text-muted">· Leave blank for all</span></legend>
        {TMDB_GENRES.map(({ id, name }) => (
          <label
            key={id}
            className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-button bg-raised px-4 font-semibold has-checked:bg-ink has-checked:text-ground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
          >
            <input type="checkbox" className="sr-only" checked={selected.has(id)} onChange={() => toggle(id)} />
            {selected.has(id) && <Check aria-hidden size={18} strokeWidth={2.5} />}
            {name}
          </label>
        ))}
      </fieldset>
      {error && (
        <p role="alert" className="mt-4 flex items-center gap-2 rounded-button bg-ink px-4 py-3 text-ground">
          <TriangleAlert aria-hidden size={20} className="shrink-0" />
          {error}
        </p>
      )}
      <div className="sticky bottom-0 mt-3 flex gap-2 bg-surface pt-3 pb-1">
        <button
          type="button"
          onClick={() => void save([], [])}
          className="min-h-13 flex-1 rounded-button bg-raised font-semibold"
        >
          Clear all
        </button>
        <button type="submit" className="min-h-13 flex-1 rounded-button bg-ink font-semibold text-ground">
          {isSaving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}
