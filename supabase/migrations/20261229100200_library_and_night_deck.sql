-- Library reads, and wanted movies in the Movie Night deck.

-- ── get_library ──────────────────────────────────────────────────────────────
-- One list, newest first, one row per movie. Want to watch is the watchlists
-- table, so movies saved before swipes had that choice count too. Placeholder
-- details that older code stored ('Unknown Director', year 0) come back null.
-- To page, pass the last row's sort_at and tmdb_movie_id.
create or replace function public.get_library(
  p_list text,
  p_search text default '',
  p_before_at timestamptz default null,
  p_before_id integer default null,
  p_limit integer default 60
) returns table (
  tmdb_movie_id integer,
  title text,
  year integer,
  director text,
  genre text,
  synopsis text,
  poster_url text,
  rating public.swipe_action,
  sort_at timestamptz
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_user_id uuid := auth.uid();
  v_search text := lower(btrim(coalesce(p_search, '')));
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;
  if p_list is null or p_list not in ('want', 'seen', 'loved') then
    raise exception 'invalid_list';
  end if;

  return query
  with listed as (
    select w.tmdb_movie_id, w.created_at as sort_at
    from public.watchlists w
    where p_list = 'want' and w.user_id = v_user_id
    union all
    select s.tmdb_movie_id, s.updated_at
    from public.swipe_states s
    where s.user_id = v_user_id
      and (
        (p_list = 'seen' and s.latest_action in ('disliked', 'watched', 'loved'))
        or (p_list = 'loved' and s.latest_action = 'loved')
      )
  )
  select
    l.tmdb_movie_id,
    d.title,
    nullif(d.year, 0),
    nullif(d.director, 'Unknown Director'),
    nullif(d.genre, 'Unknown Genre'),
    coalesce(d.synopsis, ''),
    d.poster_url,
    r.latest_action,
    l.sort_at
  from listed l
  cross join lateral (
    -- Our own copy of the movie first, then what was stored when it was saved
    -- or swiped. The last row is there so a movie is never dropped.
    select f.title, f.year, f.director, f.genre, f.synopsis, f.poster_url
    from (
      select 1 as place, m.title, m.year, m.director, m.genre, m.synopsis, m.poster_url
      from public.movies_cache m
      where m.tmdb_movie_id = l.tmdb_movie_id
      union all
      select 2, w.movie_title, w.movie_year, w.movie_director, w.movie_genre, w.movie_synopsis, w.poster_url
      from public.watchlists w
      where w.user_id = v_user_id and w.tmdb_movie_id = l.tmdb_movie_id and w.movie_title is not null
      union all
      (select 3, e.movie_title, e.movie_year, e.movie_director, e.movie_genre, e.movie_synopsis, e.poster_url
       from public.swipe_events e
       where e.user_id = v_user_id and e.tmdb_movie_id = l.tmdb_movie_id and e.movie_title is not null
       order by e.created_at desc
       limit 1)
      union all
      select 4, 'Unknown Title', null, null, null, null, null
    ) f
    order by f.place
    limit 1
  ) d
  left join public.swipe_states r
    on r.user_id = v_user_id
    and r.tmdb_movie_id = l.tmdb_movie_id
    and r.latest_action in ('disliked', 'watched', 'loved')
  where (v_search = '' or strpos(lower(d.title), v_search) > 0)
    and (
      p_before_at is null
      or p_before_id is null
      or (l.sort_at, l.tmdb_movie_id) < (p_before_at, p_before_id)
    )
  order by l.sort_at desc, l.tmdb_movie_id desc
  limit least(greatest(coalesce(p_limit, 60), 1), 100);
end;
$$;

-- ── get_library_counts ───────────────────────────────────────────────────────
create or replace function public.get_library_counts()
returns table (want integer, seen integer, loved integer)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;

  return query
  select
    (select count(*)::integer from public.watchlists w where w.user_id = v_user_id),
    count(*) filter (where s.latest_action in ('disliked', 'watched', 'loved'))::integer,
    count(*) filter (where s.latest_action = 'loved')::integer
  from public.swipe_states s
  where s.user_id = v_user_id;
end;
$$;

revoke all on function public.get_library(text, text, timestamptz, integer, integer)
  from public, anon, authenticated, service_role;
revoke all on function public.get_library_counts() from public, anon, authenticated, service_role;
grant execute on function public.get_library(text, text, timestamptz, integer, integer) to authenticated;
grant execute on function public.get_library_counts() to authenticated;

-- ── fill_movie_night_cards ───────────────────────────────────────────────────
-- As in 20260711140000_movie_night.sql, except that a movie either person wants
-- to watch stays in: it used to skip every movie either had swiped.
create or replace function public.fill_movie_night_cards(
  p_night_id uuid,
  p_host uuid,
  p_guest uuid,
  p_count integer
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing integer;
  v_inserted integer := 0;
begin
  if p_night_id is null or p_host is null or p_guest is null then
    raise exception 'p_night_id, p_host and p_guest are required';
  end if;
  if p_count is null or p_count <= 0 then
    return 0;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_night_id::text, 0));

  select count(*) into v_existing
  from public.movie_night_cards
  where night_id = p_night_id;

  if v_existing > 0 then
    return v_existing;  -- already filled (idempotent re-join)
  end if;

  with candidates as (
    select
      mc.tmdb_movie_id,
      row_number() over (order by mc.popularity desc nulls last, mc.tmdb_movie_id) as rank
    from public.movies_cache mc
    where mc.poster_url is not null
      and not exists (
        select 1 from public.swipe_states s
        where s.user_id = p_host and s.tmdb_movie_id = mc.tmdb_movie_id
          and s.latest_action <> 'want_to_watch'
      )
      and not exists (
        select 1 from public.swipe_states s
        where s.user_id = p_guest and s.tmdb_movie_id = mc.tmdb_movie_id
          and s.latest_action <> 'want_to_watch'
      )
    order by mc.popularity desc nulls last, mc.tmdb_movie_id
    limit p_count
  ),
  inserted as (
    insert into public.movie_night_cards (night_id, tmdb_movie_id, rank)
    select p_night_id, tmdb_movie_id, rank from candidates
    on conflict do nothing
    returning 1
  )
  select count(*) into v_inserted from inserted;

  return v_inserted;
end;
$$;

revoke all on function public.fill_movie_night_cards(uuid, uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.fill_movie_night_cards(uuid, uuid, uuid, integer) to service_role;
