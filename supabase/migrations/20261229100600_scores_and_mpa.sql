-- Preserve exact scores alongside legacy categorical ratings. The state snapshot
-- in undo_card_action already includes every column, including score.
alter table public.swipe_states add column score numeric check (score between 1 and 5 and mod(score, 0.5) = 0);
alter table public.swipe_events add column score numeric check (score between 1 and 5 and mod(score, 0.5) = 0);
alter table public.movies_cache add column mpa_rating text check (mpa_rating in ('G','PG','PG-13','R','NC-17'));
alter table public.user_preferences add column mpa_ratings text[] not null default '{}'
  check (mpa_ratings <@ array['G','PG','PG-13','R','NC-17']::text[]);

drop function public.import_trial_action(uuid,integer,public.swipe_action);
drop function public.record_card_action(uuid,integer,public.swipe_action);
drop function public.get_library(text,text,timestamptz,integer,integer);

create or replace function public.record_card_action(
  p_op_id uuid,
  p_tmdb_movie_id integer,
  p_action public.swipe_action,
  p_score numeric default null
) returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_state public.swipe_states;
  v_saved public.watchlists;
  v_movie record;
  v_queue_id uuid;
  v_listed_id uuid;
  v_event_id uuid;
  v_reason text;
  v_source text;
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;
  if p_op_id is null or p_tmdb_movie_id is null then
    raise exception 'invalid_input';
  end if;
  if p_action is null or p_action = 'unwatched' then
    raise exception 'invalid_action';
  end if;

  if p_score is not null and (p_score < 1 or p_score > 5 or mod(p_score, 0.5) <> 0
      or p_action::text <> case when p_score < 2 then 'disliked' when p_score < 3 then 'meh'
                               when p_score <= 4 then 'watched' else 'loved' end) then
    raise exception 'invalid_score';
  end if;

  -- Waits here if the same write, or its undo, is being handled right now.
  insert into public.finished_card_ops (user_id, op_id)
  values (v_user_id, p_op_id)
  on conflict do nothing;
  if not found then
    return 'duplicate';
  end if;

  -- One write at a time per person and movie. Released at end of transaction.
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text || ':' || p_tmdb_movie_id, 0));

  select * into v_state from public.swipe_states
  where user_id = v_user_id and tmdb_movie_id = p_tmdb_movie_id;
  select * into v_saved from public.watchlists
  where user_id = v_user_id and tmdb_movie_id = p_tmdb_movie_id;

  -- Movie details come from our own rows, never from the browser. The caps
  -- match the length checks on swipe_events and watchlists.
  select
    left(found_in.title, 300) as title,
    found_in.year,
    left(found_in.director, 300) as director,
    left(found_in.genre, 300) as genre,
    case when length(found_in.poster_url) <= 600 then found_in.poster_url end as poster_url,
    left(found_in.synopsis, 2000) as synopsis
  into v_movie
  from (
    (select 1 as place, title, year, director, genre, poster_url, synopsis
     from public.movies_cache
     where tmdb_movie_id = p_tmdb_movie_id)
    union all
    (select 2, movie_title, movie_year, movie_director, movie_genre, poster_url, movie_synopsis
     from public.swipe_events
     where user_id = v_user_id and tmdb_movie_id = p_tmdb_movie_id and movie_title is not null
     order by created_at desc
     limit 1)
    union all
    (select 3, movie_title, movie_year, movie_director, movie_genre, poster_url, movie_synopsis
     from public.watchlists
     where user_id = v_user_id and tmdb_movie_id = p_tmdb_movie_id)
  ) as found_in
  order by found_in.place
  limit 1;
  if not found then
    raise exception 'unknown_movie';
  end if;

  select reason into v_reason from public.daily_picks
  where user_id = v_user_id and tmdb_movie_id = p_tmdb_movie_id
  order by pick_date desc
  limit 1;
  v_source := case when found then 'recommendation' else 'swipe' end;

  update public.user_movie_queue
  set consumed_at = now()
  where user_id = v_user_id
    and tmdb_movie_id = p_tmdb_movie_id
    and consumed_at is null
    and discarded_at is null
  returning id into v_queue_id;

  insert into public.swipe_events (
    user_id, tmdb_movie_id, action, score, movie_title, movie_year, movie_director, movie_genre,
    poster_url, movie_synopsis, source, recommendation_reason, client_op_id, undo_snapshot, created_at
  )
  values (
    v_user_id, p_tmdb_movie_id, p_action, p_score, v_movie.title, v_movie.year, v_movie.director, v_movie.genre,
    v_movie.poster_url, v_movie.synopsis, v_source, v_reason, p_op_id,
    jsonb_build_object(
      'state', case when v_state.id is not null then to_jsonb(v_state) end,
      'saved', case when v_saved.id is not null then to_jsonb(v_saved) end,
      'queue_id', v_queue_id
    ),
    -- Not now(), which is when the transaction began: it may have waited for
    -- the lock, and undo compares these times to tell which write is newer.
    clock_timestamp()
  )
  returning id into v_event_id;

  if p_action in ('disliked', 'meh', 'watched', 'loved')
    or v_state.id is null
    or v_state.latest_action not in ('disliked', 'meh', 'watched', 'loved')
  then
    insert into public.swipe_states (user_id, tmdb_movie_id, latest_action, score)
    values (v_user_id, p_tmdb_movie_id, p_action, p_score)
    on conflict (user_id, tmdb_movie_id)
    do update set latest_action = excluded.latest_action, score = excluded.score, updated_at = now();
  end if;

  if p_action = 'want_to_watch' then
    insert into public.watchlists (
      user_id, tmdb_movie_id, movie_title, movie_year, movie_director, movie_genre,
      poster_url, movie_synopsis, source, recommendation_reason
    )
    values (
      v_user_id, p_tmdb_movie_id, v_movie.title, v_movie.year, v_movie.director, v_movie.genre,
      v_movie.poster_url, v_movie.synopsis, v_source, v_reason
    )
    on conflict (user_id, tmdb_movie_id) do nothing;
  else
    delete from public.watchlists
    where user_id = v_user_id and tmdb_movie_id = p_tmdb_movie_id;
  end if;

  -- The list row this write leaves. Undo touches no other.
  select id into v_listed_id from public.watchlists
  where user_id = v_user_id and tmdb_movie_id = p_tmdb_movie_id;
  update public.swipe_events
  set undo_snapshot = undo_snapshot || jsonb_build_object('listed_id', v_listed_id)
  where id = v_event_id;

  return 'recorded';
end;
$$;

revoke all on function public.record_card_action(uuid,integer,public.swipe_action,numeric) from public,anon,service_role;
grant execute on function public.record_card_action(uuid,integer,public.swipe_action,numeric) to authenticated;

-- Serialize the skip check with regular swipes, including from another tab.
create function public.import_trial_action(p_op_id uuid,p_tmdb_movie_id integer,p_action public.swipe_action,p_score numeric default null)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  person uuid := auth.uid();
begin
  if person is null then raise exception 'Unauthorized'; end if;
  perform pg_advisory_xact_lock(hashtextextended(person::text || ':' || p_tmdb_movie_id, 0));
  if exists(select from public.swipe_states where user_id=person and tmdb_movie_id=p_tmdb_movie_id)
    or exists(select from public.watchlists where user_id=person and tmdb_movie_id=p_tmdb_movie_id)
  then return 'skipped'; end if;
  return public.record_card_action(p_op_id,p_tmdb_movie_id,p_action,p_score);
end;
$$;
revoke all on function public.import_trial_action(uuid,integer,public.swipe_action,numeric) from public,anon,service_role;
grant execute on function public.import_trial_action(uuid,integer,public.swipe_action,numeric) to authenticated;

-- Empty selections are unrestricted. A selected rating always requires a known
-- US certificate. Both participants must accept a movie before it is dealt.
create function public.matches_movie_filters(p_user uuid, p_rating text, p_genre text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select not exists (
    select from public.user_preferences p
    where p.user_id = p_user and (
      (cardinality(p.mpa_ratings) > 0 and not coalesce(p_rating = any(p.mpa_ratings), false))
      or (cardinality(p.genres) > 0 and not exists (
        select from (values
          (28, 'Action'),
          (12, 'Adventure'),
          (16, 'Animation'),
          (35, 'Comedy'),
          (80, 'Crime'),
          (99, 'Documentary'),
          (18, 'Drama'),
          (10751, 'Family'),
          (14, 'Fantasy'),
          (36, 'History'),
          (27, 'Horror'),
          (10402, 'Music'),
          (9648, 'Mystery'),
          (10749, 'Romance'),
          (878, 'Science Fiction'),
          (10770, 'TV Movie'),
          (53, 'Thriller'),
          (10752, 'War'),
          (37, 'Western')
        ) as genre(id, name)
        where genre.id = any(p.genres) and genre.name = any(string_to_array(p_genre, ', '))
      ))
    )
  );
$$;
revoke all on function public.matches_movie_filters(uuid,text,text) from public,anon,authenticated;
grant execute on function public.matches_movie_filters(uuid,text,text) to service_role;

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
  score numeric,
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
        (p_list = 'seen' and s.latest_action in ('disliked', 'meh', 'watched', 'loved'))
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
    r.score,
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
    and r.latest_action in ('disliked', 'meh', 'watched', 'loved')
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
    count(*) filter (where s.latest_action in ('disliked', 'meh', 'watched', 'loved'))::integer,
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
      and public.matches_movie_filters(p_host, mc.mpa_rating, mc.genre)
      and public.matches_movie_filters(p_guest, mc.mpa_rating, mc.genre)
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

create or replace function public.fill_queue_from_pool(
  p_user_id uuid,
  p_count integer,
  p_year_from integer default null,
  p_year_to integer default null,
  p_min_vote numeric default null,
  p_genres text[] default null
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next_rank bigint;
  v_inserted integer := 0;
begin
  if p_user_id is null then
    raise exception 'p_user_id is required';
  end if;
  if p_count is null or p_count <= 0 then
    return 0;
  end if;

  -- Serialize concurrent refills for the same user. Released at end of txn.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  select coalesce(max(queue_rank), 0)
  into v_next_rank
  from public.user_movie_queue
  where user_id = p_user_id
    and consumed_at is null
    and discarded_at is null;

  with candidates as (
    select
      mc.tmdb_movie_id,
      mc.source_tier,
      case mc.source_tier
        when 'mainstream' then 1
        when 'broader-mainstream' then 2
        when 'niche' then 3
        else 4
      end as tier_priority,
      mc.pool_rank
    from public.movies_cache mc
    where mc.pool_rank is not null
      and public.matches_movie_filters(p_user_id, mc.mpa_rating, mc.genre)
      and (p_year_from is null or mc.year >= p_year_from)
      and (p_year_to is null or mc.year <= p_year_to)
      and (p_min_vote is null or mc.vote_average >= p_min_vote)
      and (
        p_genres is null
        or exists (
          select 1 from unnest(p_genres) as g
          where mc.genre ilike '%' || g || '%'
        )
      )
      and not exists (
        select 1 from public.swipe_states s
        where s.user_id = p_user_id and s.tmdb_movie_id = mc.tmdb_movie_id
      )
      and not exists (
        select 1 from public.user_movie_queue q
        where q.user_id = p_user_id
          and q.tmdb_movie_id = mc.tmdb_movie_id
          and q.consumed_at is null
          and q.discarded_at is null
      )
      and not exists (
        select 1 from public.watchlists w
        where w.user_id = p_user_id and w.tmdb_movie_id = mc.tmdb_movie_id
      )
    order by tier_priority, mc.pool_rank
    limit p_count
  ),
  ranked as (
    select
      tmdb_movie_id,
      source_tier,
      row_number() over (order by tier_priority, pool_rank) as offset_idx
    from candidates
  ),
  inserted as (
    insert into public.user_movie_queue (user_id, tmdb_movie_id, queue_rank, source_tier)
    select p_user_id, tmdb_movie_id, v_next_rank + offset_idx, source_tier
    from ranked
    on conflict do nothing
    returning 1
  )
  select count(*) into v_inserted from inserted;

  return v_inserted;
end;
$$;

revoke all on function public.fill_queue_from_pool(uuid, integer, integer, integer, numeric, text[]) from public, anon, authenticated;
grant execute on function public.fill_queue_from_pool(uuid, integer, integer, integer, numeric, text[]) to service_role;

notify pgrst, 'reload schema';
