import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@/lib/logger';
import type { ActionResult } from '@/types/actions';
import type { Rating } from '@/types/cards';
import type { LibraryList, LibraryPage } from '@/types/shelf';
import type { Database } from '@/types/supabase';

const PAGE_SIZE = 60;

/** One page of one list, for whoever `client` is signed in as. */
export async function loadLibrary(
  client: SupabaseClient<Database>,
  list: LibraryList,
  search: string,
  before: LibraryPage['next']
): Promise<ActionResult<LibraryPage>> {
  const [rows, counts] = await Promise.all([
    client.rpc('get_library', {
      p_list: list,
      p_search: search,
      p_before_at: before?.at,
      p_before_id: before?.id,
      // One more than a page, to know whether there is another.
      p_limit: PAGE_SIZE + 1,
    }),
    client.rpc('get_library_counts').single(),
  ]);

  const error = rows.error ?? counts.error;
  if (error || !rows.data || !counts.data) {
    logger.warn('LOAD_LIBRARY_FAILED', { list, error: error?.message });
    return { ok: false, code: 'load_failed', message: 'Your library did not load. Try again.' };
  }

  const items = rows.data.slice(0, PAGE_SIZE).map((row) => ({
    tmdbId: row.tmdb_movie_id,
    title: row.title,
    year: row.year,
    director: row.director,
    genre: row.genre,
    synopsis: row.synopsis,
    posterUrl: row.poster_url,
    rating: (row.score ?? row.rating) as Rating | null,
    sortAt: row.sort_at,
  }));
  const last = items.at(-1);

  return {
    ok: true,
    data: {
      items,
      next: last && rows.data.length > PAGE_SIZE ? { at: last.sortAt, id: last.tmdbId } : null,
      counts: { want: counts.data.want, seen: counts.data.seen, loved: counts.data.loved },
    },
  };
}
