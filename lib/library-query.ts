import { isMovieId } from '@/lib/movie-card';
import type { LibraryList, LibraryPage } from '@/types/shelf';

const MAX_SEARCH = 100;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;

export type LibraryQuery = { list: LibraryList; search: string; before: LibraryPage['next'] };

export function isLibraryList(value: unknown): value is LibraryList {
  return value === 'want' || value === 'seen' || value === 'loved';
}

/** Reads the query of GET /api/library. Null when it makes no sense. */
export function parseLibraryQuery(params: URLSearchParams): LibraryQuery | null {
  const list = params.get('list');
  if (!isLibraryList(list)) return null;

  const search = (params.get('q') ?? '').trim().slice(0, MAX_SEARCH);

  const at = params.get('beforeAt');
  const id = params.get('beforeId');
  if (at === null && id === null) return { list, search, before: null };
  if (at === null || id === null) return null;
  // The time is passed on as it came: a JavaScript date would lose microseconds.
  if (!TIMESTAMP.test(at) || Number.isNaN(Date.parse(at))) return null;
  if (!/^\d+$/.test(id) || !isMovieId(Number(id))) return null;
  return { list, search, before: { at, id: Number(id) } };
}
