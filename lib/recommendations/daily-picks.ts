import 'server-only';
import { isScore } from '../ratings';

import { CARD_COLUMNS, toMovieCard } from '@/lib/movie-card';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Decision } from '@/types/cards';
import type { DailyPick, PicksResponse } from '@/types/picks';

const SWIPES_NEEDED = 5;
/** As in claim_daily_pick_set: after this, whoever was making them has died. */
const MAKING_MS = 60_000;

export type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

export function adminClient(): Admin {
  const admin = createAdminClient();
  if (!admin) throw new Error('The database is not configured');
  return admin;
}

/** The data of a query, or its error thrown. */
export function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error) throw new Error(result.error.message);
  return result.data as NonNullable<T>;
}

/**
 * Today's picks if they are made, and otherwise what stands in the way.
 * Never makes any. When a clock has moved back, `date` can be before the newest
 * set: that set is shown, since another one would be a second set for the day.
 */
export async function loadPicks(userId: string, date: string): Promise<PicksResponse> {
  const admin = adminClient();
  const set = await findSet(admin, userId, date);
  if (set?.status === 'ready') {
    return { status: 'ready', date: set.date, picks: await readPicks(admin, userId, set.date) };
  }
  if (set && Date.now() - set.startedAt < MAKING_MS) return { status: 'making' };
  return (await whatIsMissing(admin, userId)) ?? { status: 'none' };
}

/** The set for this date, or else the newest one after it. */
export async function findSet(admin: Admin, userId: string, date: string) {
  const rows = must(
    await admin
      .from('daily_pick_sets')
      .select('pick_date, status, started_at')
      .eq('user_id', userId)
      .gte('pick_date', date)
      .order('pick_date')
  );
  const row = rows[0]?.pick_date === date ? rows[0] : rows.at(-1);
  return row ? { date: row.pick_date, status: row.status, startedAt: Date.parse(row.started_at) } : null;
}

/** Whether they have swiped or saved enough, and liked anything at all. */
async function whatIsMissing(admin: Admin, userId: string): Promise<PicksResponse | null> {
  const [states, saved, liked] = await Promise.all([
    admin.from('swipe_states').select('tmdb_movie_id').eq('user_id', userId).limit(SWIPES_NEEDED),
    admin.from('watchlists').select('tmdb_movie_id').eq('user_id', userId).limit(SWIPES_NEEDED),
    admin
      .from('swipe_states')
      .select('tmdb_movie_id')
      .eq('user_id', userId)
      .in('latest_action', ['watched', 'loved'])
      .limit(1),
  ]);
  const savedRows = must(saved);
  const movies = new Set([...must(states), ...savedRows].map((row) => row.tmdb_movie_id));
  if (movies.size < SWIPES_NEEDED) return { status: 'needs_swipes', remaining: SWIPES_NEEDED - movies.size };
  if (savedRows.length === 0 && must(liked).length === 0) return { status: 'needs_positive' };
  return null;
}

async function readPicks(admin: Admin, userId: string, date: string): Promise<DailyPick[]> {
  const rows = must(
    await admin
      .from('daily_picks')
      .select('position, tmdb_movie_id, reason, model, influence_ids')
      .eq('user_id', userId)
      .eq('pick_date', date)
      .order('position')
  );
  const ids = rows.map((row) => row.tmdb_movie_id);
  const allIds = [...new Set([...ids, ...rows.flatMap((row) => row.influence_ids)])];
  const [movies, decisions] = await Promise.all([
    admin.from('movies_cache').select(CARD_COLUMNS).in('tmdb_movie_id', allIds),
    readDecisions(admin, userId, ids),
  ]);
  const cards = new Map(must(movies).map((row) => [row.tmdb_movie_id, toMovieCard(row)]));

  return rows.flatMap(({ position, tmdb_movie_id: id, reason, model, influence_ids }) => {
    const card = cards.get(id);
    const influences = influence_ids.flatMap((source) => {
      const movie = cards.get(source);
      return movie ? [{ tmdbId: source, title: movie.title, posterUrl: movie.posterUrl }] : [];
    });
    return card
      ? [{ ...card, position, reason, model, influences, decision: decisions.get(id) ?? null }]
      : [];
  });
}

/**
 * The last thing the person did with each movie, left out if it no longer
 * holds because they have since forgotten the movie or taken it off their list.
 */
async function readDecisions(admin: Admin, userId: string, ids: number[]): Promise<Map<number, Decision>> {
  const [states, saved, events] = await Promise.all([
    admin.from('swipe_states').select('tmdb_movie_id').eq('user_id', userId).in('tmdb_movie_id', ids),
    admin.from('watchlists').select('tmdb_movie_id').eq('user_id', userId).in('tmdb_movie_id', ids),
    admin
      .from('swipe_events')
      .select('tmdb_movie_id, action, score, client_op_id, undo_snapshot')
      .eq('user_id', userId)
      .in('tmdb_movie_id', ids)
      .order('created_at', { ascending: false }),
  ]);
  const swiped = new Set(must(states).map((row) => row.tmdb_movie_id));
  const wanted = new Set(must(saved).map((row) => row.tmdb_movie_id));

  const decisions = new Map<number, Decision>();
  const seen = new Set<number>();
  for (const event of must(events)) {
    const id = event.tmdb_movie_id;
    if (seen.has(id)) continue;
    seen.add(id);
    if (event.action === 'unwatched') continue;
    if (event.action === 'want_to_watch' ? !wanted.has(id) : !swiped.has(id)) continue;
    decisions.set(id, { action: isScore(event.score) ? event.score : event.action, opId: event.undo_snapshot ? event.client_op_id : null });
  }
  for (const id of wanted) {
    if (!decisions.has(id)) decisions.set(id, { action: 'want_to_watch', opId: null });
  }
  return decisions;
}
