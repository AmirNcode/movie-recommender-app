-- One swipe in one transaction, safe to retry and possible to undo.
--
-- record_swipe_event stays as it is: the app that is live now uses it, and
-- rolling back to that app needs it too.

alter table public.swipe_events
  add column if not exists client_op_id uuid,
  add column if not exists undo_snapshot jsonb;

comment on column public.swipe_events.client_op_id is
  'The id the browser gave this write, so a retry cannot count twice.';
comment on column public.swipe_events.undo_snapshot is
  'What undo puts back: the earlier swipe_states row (state) and watchlists row (saved), each whole or null, the deck card this write used up (queue_id), and the watchlists row it left (listed_id).';

create unique index if not exists swipe_events_user_op_idx
  on public.swipe_events (user_id, client_op_id)
  where client_op_id is not null;

-- ── finished_card_ops ────────────────────────────────────────────────────────
-- Every write that is done with, by the id the browser gave it. A browser that
-- got no answer sends again, perhaps after newer choices and perhaps after an
-- undo deleted the event, so the events alone cannot tell what was handled.
create table if not exists public.finished_card_ops (
  user_id uuid not null references auth.users on delete cascade,
  op_id uuid not null,
  finished_at timestamptz not null default now(),
  primary key (user_id, op_id)
);

alter table public.finished_card_ops enable row level security;

create policy "Users can read own finished ops"
  on public.finished_card_ops for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can add own finished ops"
  on public.finished_card_ops for insert to authenticated
  with check ((select auth.uid()) = user_id);

revoke all on public.finished_card_ops from anon, authenticated;
grant select, insert on public.finished_card_ops to authenticated;
grant all on public.finished_card_ops to service_role;

-- ── record_card_action ───────────────────────────────────────────────────────
-- A rating is replaced only by another rating. Any rating, and not_interested,
-- takes the movie off the list. Returns 'recorded' or 'duplicate'.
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

  update public.user_movie_queue
  set consumed_at = now()
  where user_id = v_user_id
    and tmdb_movie_id = p_tmdb_movie_id
    and consumed_at is null
    and discarded_at is null
  returning id into v_queue_id;

  insert into public.swipe_events (
    user_id, tmdb_movie_id, action, movie_title, movie_year, movie_director, movie_genre,
    poster_url, movie_synopsis, source, client_op_id, undo_snapshot, created_at
  )
  values (
    v_user_id, p_tmdb_movie_id, p_action, v_movie.title, v_movie.year, v_movie.director, v_movie.genre,
    v_movie.poster_url, v_movie.synopsis, 'swipe', p_op_id,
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
      poster_url, movie_synopsis, source
    )
    values (
      v_user_id, p_tmdb_movie_id, v_movie.title, v_movie.year, v_movie.director, v_movie.genre,
      v_movie.poster_url, v_movie.synopsis, 'swipe'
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

-- ── undo_card_action ─────────────────────────────────────────────────────────
-- Reverses one write exactly, and puts its card back at the front of the deck
-- if it came from there. Returns 'undone', 'not_found' or 'superseded' (the
-- same movie has a newer write, or was forgotten since).
create or replace function public.undo_card_action(p_op_id uuid) returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_movie_id integer;
  v_event public.swipe_events;
  v_listed_id uuid;
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;

  if p_op_id is null then
    raise exception 'invalid_input';
  end if;

  -- If the write has not arrived yet, this turns it away when it does. If it is
  -- being handled right now, this waits for it.
  insert into public.finished_card_ops (user_id, op_id)
  values (v_user_id, p_op_id)
  on conflict do nothing;

  select tmdb_movie_id into v_movie_id from public.swipe_events
  where user_id = v_user_id and client_op_id = p_op_id;
  if not found then
    return 'not_found';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text || ':' || v_movie_id, 0));

  -- Read again: another undo may have finished while this one waited.
  select * into v_event from public.swipe_events
  where user_id = v_user_id and client_op_id = p_op_id;
  if not found then
    return 'not_found';
  end if;

  if v_event.undo_snapshot is null or exists (
    select 1 from public.swipe_events
    where user_id = v_user_id
      and tmdb_movie_id = v_movie_id
      and created_at > v_event.created_at
  ) then
    return 'superseded';
  end if;

  delete from public.swipe_states where user_id = v_user_id and tmdb_movie_id = v_movie_id;
  if jsonb_typeof(v_event.undo_snapshot -> 'state') = 'object' then
    insert into public.swipe_states
    select * from jsonb_populate_record(null::public.swipe_states, v_event.undo_snapshot -> 'state');
  end if;

  -- Something else may have changed the list since, such as a movie night.
  -- Then the list stays as it is.
  select id into v_listed_id from public.watchlists
  where user_id = v_user_id and tmdb_movie_id = v_movie_id;
  if v_listed_id is not distinct from (v_event.undo_snapshot ->> 'listed_id')::uuid then
    delete from public.watchlists where id = v_listed_id;
    if jsonb_typeof(v_event.undo_snapshot -> 'saved') = 'object' then
      insert into public.watchlists
      select * from jsonb_populate_record(null::public.watchlists, v_event.undo_snapshot -> 'saved');
    end if;
  end if;

  update public.user_movie_queue q
  set
    consumed_at = null,
    queue_rank = coalesce((
      select min(a.queue_rank) from public.user_movie_queue a
      where a.user_id = v_user_id and a.consumed_at is null and a.discarded_at is null
    ), 1) - 1
  where q.id = (v_event.undo_snapshot ->> 'queue_id')::uuid
    and q.user_id = v_user_id
    and q.discarded_at is null
    and not exists (
      select 1 from public.user_movie_queue a
      where a.user_id = v_user_id
        and a.tmdb_movie_id = v_movie_id
        and a.consumed_at is null
        and a.discarded_at is null
    );

  delete from public.swipe_events where id = v_event.id;
  return 'undone';
end;
$$;

-- ── forget_movie ─────────────────────────────────────────────────────────────
-- Forgets a rating, so the movie can come up again. Leaves the watchlist alone.
-- Earlier writes can no longer be undone, or undo would bring back the rating.
-- Returns 'forgotten' or 'duplicate'.
create or replace function public.forget_movie(p_op_id uuid, p_tmdb_movie_id integer) returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;
  if p_op_id is null or p_tmdb_movie_id is null then
    raise exception 'invalid_input';
  end if;

  insert into public.finished_card_ops (user_id, op_id)
  values (v_user_id, p_op_id)
  on conflict do nothing;
  if not found then
    return 'duplicate';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text || ':' || p_tmdb_movie_id, 0));

  delete from public.swipe_states
  where user_id = v_user_id and tmdb_movie_id = p_tmdb_movie_id;

  update public.swipe_events
  set undo_snapshot = null
  where user_id = v_user_id and tmdb_movie_id = p_tmdb_movie_id and undo_snapshot is not null;

  return 'forgotten';
end;
$$;

revoke all on function public.record_card_action(uuid, integer, public.swipe_action)
  from public, anon, authenticated, service_role;
revoke all on function public.undo_card_action(uuid) from public, anon, authenticated, service_role;
revoke all on function public.forget_movie(uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.record_card_action(uuid, integer, public.swipe_action) to authenticated;
grant execute on function public.undo_card_action(uuid) to authenticated;
grant execute on function public.forget_movie(uuid, integer) to authenticated;
