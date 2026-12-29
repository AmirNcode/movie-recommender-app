import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase';
import { isScore } from './ratings';
import type { MovieCard, Rating, Decision } from '@/types/cards';
import { CARD_COLUMNS, toMovieCard, isMovieId } from './movie-card';

export type MovieDetails = MovieCard & {
  cast: string[];
  reason: string | null;
  onList: boolean;
  rating: Rating | null;
  decision: Decision | null;
};

export async function loadMovieDetails(client: SupabaseClient<Database>, tmdbId: number): Promise<MovieDetails | null> {
  if (!isMovieId(tmdbId)) return null;
  // All personal reads use the caller's session and row policies.
  const [cache, saved, event, state, pick] = await Promise.all([
    client.from('movies_cache').select(`${CARD_COLUMNS}, top_actors`).eq('tmdb_movie_id', tmdbId).maybeSingle().throwOnError(),
    client.from('watchlists').select('*').eq('tmdb_movie_id', tmdbId).maybeSingle().throwOnError(),
    client
      .from('swipe_events')
      .select('*')
      .eq('tmdb_movie_id', tmdbId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .throwOnError(),
    client.from('swipe_states').select('latest_action, score').eq('tmdb_movie_id', tmdbId).maybeSingle().throwOnError(),
    client
      .from('daily_picks')
      .select('reason')
      .eq('tmdb_movie_id', tmdbId)
      .order('pick_date', { ascending: false })
      .limit(1)
      .maybeSingle()
      .throwOnError(),
  ]);
  const copy = saved.data ?? event.data;
  const card =
    cache.data ??
    (copy?.movie_title
      ? {
          tmdb_movie_id: tmdbId,
          title: copy.movie_title,
          director: copy.movie_director,
          genre: copy.movie_genre,
          year: copy.movie_year,
          synopsis: copy.movie_synopsis,
          poster_url: copy.poster_url,
        }
      : null);
  if (!card) return null;
  const last = state.data?.latest_action;
  const rating = isScore(state.data?.score) ? state.data.score : last === 'meh' || last === 'watched' || last === 'disliked' || last === 'loved' ? last : null;
  // History survives a removal. Only a current state or list row is actionable.
  const recent = event.data?.action;
  const action = recent === 'want_to_watch' ? saved.data && recent : last && recent;
  return {
    ...toMovieCard(card),
    cast: (cache.data?.top_actors ?? []).filter((name) => name?.trim()).slice(0, 3),
    rating,
    onList: !!saved.data,
    reason: pick.data?.reason ?? saved.data?.recommendation_reason ?? event.data?.recommendation_reason ?? null,
    decision:
      action && action !== 'unwatched'
        ? { action: isScore(event.data?.score) ? event.data.score : action, opId: event.data?.undo_snapshot ? event.data.client_op_id : null }
        : null,
  };
}
