-- Daily picks must span genres, so the closest movies of every genre are needed
-- and not only the closest hundred overall.
--
-- Adding 0 to the distance keeps the planner off the HNSW index. An index scan
-- returns at most hnsw.ef_search rows (40 by default) before the filters below
-- drop any. The pool is a few hundred rows, so sorting all of it is cheap.
create or replace function public.match_candidates(
  p_user_id uuid,
  p_query extensions.vector(768),
  p_count integer default 30
) returns table (
  tmdb_movie_id integer,
  title text,
  year integer,
  director text,
  genre text,
  synopsis text,
  poster_url text,
  similarity double precision
)
language sql
security definer
set search_path = ''
as $$
  select
    mc.tmdb_movie_id,
    mc.title,
    mc.year,
    mc.director,
    mc.genre,
    mc.synopsis,
    mc.poster_url,
    1 - (mc.embedding operator(extensions.<=>) p_query) as similarity
  from public.movies_cache mc
  where mc.pool_rank is not null
    and mc.embedding is not null
    and not exists (
      select 1 from public.swipe_states ss
      where ss.user_id = p_user_id and ss.tmdb_movie_id = mc.tmdb_movie_id
    )
    and not exists (
      select 1 from public.watchlists w
      where w.user_id = p_user_id and w.tmdb_movie_id = mc.tmdb_movie_id
    )
  order by (mc.embedding operator(extensions.<=>) p_query) + 0
  limit greatest(1, least(p_count, 400));
$$;

revoke all on function public.match_candidates(uuid, extensions.vector, integer)
  from public, anon, authenticated;
grant execute on function public.match_candidates(uuid, extensions.vector, integer)
  to service_role;
