-- Five picks a day per person. Only the server writes them.

create table if not exists public.daily_pick_sets (
  user_id uuid not null references auth.users on delete cascade,
  pick_date date not null,
  status text not null default 'making' check (status in ('making', 'ready')),
  started_at timestamptz not null default now(),
  primary key (user_id, pick_date)
);

create table if not exists public.daily_picks (
  user_id uuid not null,
  pick_date date not null,
  position smallint not null check (position between 1 and 5),
  tmdb_movie_id integer not null,
  reason text not null check (length(reason) <= 200),
  primary key (user_id, pick_date, position),
  unique (user_id, pick_date, tmdb_movie_id),
  foreign key (user_id, pick_date)
    references public.daily_pick_sets (user_id, pick_date) on delete cascade
);

create index if not exists daily_picks_user_movie_idx
  on public.daily_picks (user_id, tmdb_movie_id, pick_date desc);

alter table public.daily_pick_sets enable row level security;
alter table public.daily_picks enable row level security;

create policy "Users can read own pick sets"
  on public.daily_pick_sets for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can read own picks"
  on public.daily_picks for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.daily_pick_sets, public.daily_picks from anon, authenticated;
grant select on public.daily_pick_sets, public.daily_picks to authenticated;
grant all on public.daily_pick_sets, public.daily_picks to service_role;

-- ── claim_daily_pick_set ─────────────────────────────────────────────────────
-- Decides who makes a day's picks, so that one AI request is paid for, not two.
--   claimed  the caller makes them, then saves or releases
--   making   someone else is, and started less than a minute ago
--   ready    they are saved
--   stale    the day is before the newest one: a clock moved back, or time zones
create or replace function public.claim_daily_pick_set(p_user_id uuid, p_date date) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_set public.daily_pick_sets;
begin
  if p_user_id is null or p_date is null then
    raise exception 'invalid_input';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('daily_picks:' || p_user_id, 0));

  select * into v_set from public.daily_pick_sets
  where user_id = p_user_id and pick_date = p_date;

  if found then
    if v_set.status = 'ready' then
      return 'ready';
    end if;
    if v_set.started_at > clock_timestamp() - interval '60 seconds' then
      return 'making';
    end if;
    update public.daily_pick_sets set started_at = clock_timestamp()
    where user_id = p_user_id and pick_date = p_date;
    return 'claimed';
  end if;

  if exists (
    select 1 from public.daily_pick_sets
    where user_id = p_user_id and pick_date > p_date
  ) then
    return 'stale';
  end if;

  insert into public.daily_pick_sets (user_id, pick_date, started_at)
  values (p_user_id, p_date, clock_timestamp());
  return 'claimed';
end;
$$;

-- ── save_daily_picks ─────────────────────────────────────────────────────────
-- p_picks is [{ tmdb_movie_id, reason }] in order. The first save of a day wins,
-- and later ones return false. Works without a claim, which a slower request
-- may have released.
create or replace function public.save_daily_picks(p_user_id uuid, p_date date, p_picks jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null or p_date is null then
    raise exception 'invalid_input';
  end if;
  if p_picks is null
    or jsonb_typeof(p_picks) <> 'array'
    or jsonb_array_length(p_picks) not between 1 and 5
  then
    raise exception 'invalid_picks';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('daily_picks:' || p_user_id, 0));

  insert into public.daily_pick_sets (user_id, pick_date, status)
  values (p_user_id, p_date, 'ready')
  on conflict (user_id, pick_date) do update set status = 'ready'
  where daily_pick_sets.status = 'making';
  if not found then
    return false;
  end if;

  insert into public.daily_picks (user_id, pick_date, position, tmdb_movie_id, reason)
  select p_user_id, p_date, pick.place, (pick.item ->> 'tmdb_movie_id')::integer, pick.item ->> 'reason'
  from jsonb_array_elements(p_picks) with ordinality as pick (item, place);
  return true;
end;
$$;

-- ── release_daily_pick_set ───────────────────────────────────────────────────
-- Gives a day up after a failure, so the next request need not wait a minute.
create or replace function public.release_daily_pick_set(p_user_id uuid, p_date date) returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.daily_pick_sets
  where user_id = p_user_id and pick_date = p_date and status = 'making';
$$;

revoke all on function public.claim_daily_pick_set(uuid, date) from public, anon, authenticated;
revoke all on function public.save_daily_picks(uuid, date, jsonb) from public, anon, authenticated;
revoke all on function public.release_daily_pick_set(uuid, date) from public, anon, authenticated;
grant execute on function public.claim_daily_pick_set(uuid, date) to service_role;
grant execute on function public.save_daily_picks(uuid, date, jsonb) to service_role;
grant execute on function public.release_daily_pick_set(uuid, date) to service_role;

-- ── record_card_action ───────────────────────────────────────────────────────
-- As in 20261229100100_card_actions.sql, and a movie that was one of the
-- person's picks is stored as a recommendation, with the newest reason.
create or replace function public.record_card_action(
  p_op_id uuid,
  p_tmdb_movie_id integer,
  p_action public.swipe_action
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
    user_id, tmdb_movie_id, action, movie_title, movie_year, movie_director, movie_genre,
    poster_url, movie_synopsis, source, recommendation_reason, client_op_id, undo_snapshot, created_at
  )
  values (
    v_user_id, p_tmdb_movie_id, p_action, v_movie.title, v_movie.year, v_movie.director, v_movie.genre,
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

  if p_action in ('disliked', 'watched', 'loved')
    or v_state.id is null
    or v_state.latest_action not in ('disliked', 'watched', 'loved')
  then
    insert into public.swipe_states (user_id, tmdb_movie_id, latest_action)
    values (v_user_id, p_tmdb_movie_id, p_action)
    on conflict (user_id, tmdb_movie_id)
    do update set latest_action = excluded.latest_action, updated_at = now();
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
