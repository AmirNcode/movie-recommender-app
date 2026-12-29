'use client';

import { Check, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { setPreferences } from '@/actions/preferences';
import { Sheet } from '@/components/ui/sheet';
import { TMDB_GENRES } from '@/lib/tmdb-genres';

type Props = {
  genres: number[];
  /** Runs after the choice is saved. */
  onSaved: (genres: number[]) => void;
};

export function FilterSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Genres">
      {/* A new form each time, so that a choice that was not saved is forgotten. */}
      <FilterForm key={String(open)} {...form} />
    </Sheet>
  );
}

function FilterForm({ genres, onSaved }: Props) {
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set(genres));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(id: number) {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
  }

  async function save(ids: number[]) {
    if (isSaving) return;
    setIsSaving(true);
    setError(null);
    const result = await setPreferences(ids).catch(() => null);
    setIsSaving(false);
    if (result?.ok) onSaved(result.data.genres);
    else setError(result?.message ?? 'Your genres were not saved. Check your connection and try again.');
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void save([...selected]);
      }}
    >
      <p className="text-muted">Pick the ones you want to see. With none picked, you see everything.</p>
      <fieldset className="mt-4 flex flex-wrap gap-2">
        <legend className="sr-only">Genres</legend>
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
          onClick={() => void save([])}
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
