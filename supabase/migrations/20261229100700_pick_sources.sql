-- Freeze each explanation's sources along with the pick.
alter table public.daily_picks
  add column model text,
  add column influence_ids integer[] not null default '{}' check (cardinality(influence_ids) <= 3);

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

  insert into public.daily_picks (user_id, pick_date, position, tmdb_movie_id, reason, model, influence_ids)
  select p_user_id, p_date, pick.place, (pick.item ->> 'tmdb_movie_id')::integer, pick.item ->> 'reason',
    pick.item ->> 'model',
    array(select value::integer from jsonb_array_elements_text(pick.item -> 'influence_ids') as ids(value))
  from jsonb_array_elements(p_picks) with ordinality as pick (item, place);
  return true;
end;
$$;

notify pgrst, 'reload schema';
