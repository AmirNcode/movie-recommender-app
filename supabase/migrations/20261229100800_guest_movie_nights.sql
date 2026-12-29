-- Separate from the legacy pair-only tables so old sessions remain isolated.
-- Only the server can deal cards or submit votes. No guest Auth users.
create table public.night_rooms (
  code text primary key check (code ~ '^[A-Z2-9]{6}$'),
  host_id uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  rule text not null check (rule in ('everyone', 'majority')),
  genres text[] not null default '{}',
  ratings text[] not null default '{}',
  phase text not null default 'lobby' check (phase in ('lobby','active','matched','finished','ended')),
  deck integer[] not null default '{}',
  winner integer
);
create index night_rooms_by_host on public.night_rooms(host_id,created_at desc);

create table public.night_members (
  id uuid primary key default gen_random_uuid(),
  room text not null references public.night_rooms on delete cascade,
  joined_at timestamptz not null default clock_timestamp(),
  nickname text not null check (length(btrim(nickname)) between 1 and 24),
  account uuid references auth.users on delete cascade,
  guest_hash text,
  -- Votes are always appended in deck order. Each index is one immutable vote.
  votes boolean[] not null default '{}',
  check ((account is null) <> (guest_hash is null)),
  unique (room,account),
  unique (room,guest_hash)
);
create unique index night_unique_names on public.night_members(room,lower(nickname));
create index night_guests on public.night_members(guest_hash) where guest_hash is not null;
create index night_accounts on public.night_members(account);

alter table public.night_rooms enable row level security;
alter table public.night_members enable row level security;
revoke all on public.night_rooms, public.night_members from public, anon, authenticated;
grant all on public.night_rooms, public.night_members to service_role;

-- Membership, start, end and vote transitions serialize on the same room.
-- The snapshot never exposes another member's identity token or ballot.
create or replace function public.night_step(p_code text, p_command text, p_account uuid default null, p_guest_hash text default null, p_input jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  r public.night_rooms;
  me public.night_members;
  n integer;
  threshold integer;
  slot integer;
  is_host boolean;
  cards jsonb;
  people jsonb;
begin
  if p_command = 'create' then
    if p_account is null then raise exception 'host_only'; end if;
    insert into public.night_rooms(code,host_id,rule,genres,ratings)
    values (p_code,p_account,p_input->>'rule',
      array(select jsonb_array_elements_text(p_input->'genres')),
      array(select jsonb_array_elements_text(p_input->'ratings')));
  end if;
  if p_command = 'read' then
    select * into r from public.night_rooms where code=p_code;
  else
    select * into r from public.night_rooms where code=p_code for update;
  end if;
  if r.code is null then raise exception 'invalid_code'; end if;
  if r.created_at + interval '24 hours' <= clock_timestamp() or r.phase='ended' then
    return jsonb_build_object('phase','ended');
  end if;
  is_host := coalesce(p_account=r.host_id,false);
  select * into me from public.night_members
    where room=p_code and (account=p_account or (p_account is null and guest_hash=p_guest_hash));
  select count(*) into n from public.night_members where room=p_code;
  if me.id is null then
    if r.phase <> 'lobby' then raise exception 'already_started'; end if;
    if n >= 10 then raise exception 'room_full'; end if;
    if p_command='read' then return jsonb_build_object('phase','invite'); end if;
    if p_command not in ('join','create') then raise exception 'not_member'; end if;
    begin
      insert into public.night_members(room,nickname,account,guest_hash)
      values(p_code,p_input->>'nickname',p_account,p_guest_hash) returning * into me;
    exception when unique_violation then raise exception 'name_taken';
    end;
    n := n+1;
  end if;
  threshold := case when r.rule='everyone' then n else n/2+1 end;

  if p_command in ('start','end','configure') and not is_host then raise exception 'host_only'; end if;
  if p_command='end' then
    update public.night_rooms set phase='ended' where code=p_code;
    return jsonb_build_object('phase','ended');
  elsif p_command='configure' then
    if r.phase <> 'lobby' then raise exception 'already_started'; end if;
    update public.night_rooms set
      genres=array(select jsonb_array_elements_text(p_input->'genres')),
      ratings=array(select jsonb_array_elements_text(p_input->'ratings'))
    where code=p_code returning * into r;
  elsif p_command='start' and r.phase='lobby' then
    if n<2 then raise exception 'need_players'; end if;
    r.deck := array(
      select m.tmdb_movie_id from public.movies_cache m
      where m.poster_url is not null
        and (cardinality(r.ratings)=0 or m.mpa_rating=any(r.ratings))
        and (cardinality(r.genres)=0 or string_to_array(m.genre, ', ') && r.genres)
        and not exists (
          select 1 from public.night_members a join public.swipe_states s on s.user_id=a.account
          where a.room=p_code and s.tmdb_movie_id=m.tmdb_movie_id and s.latest_action <> 'want_to_watch'
        )
      order by m.popularity desc nulls last, m.tmdb_movie_id limit 30
    );
    if cardinality(r.deck)=0 then raise exception 'no_movies'; end if;
    update public.night_rooms set phase='active', deck=r.deck where code=p_code returning * into r;
  elsif p_command='vote' and r.phase='active' then
    slot := cardinality(me.votes)+1;
    if r.deck[slot] is distinct from (p_input->>'movie')::integer or r.deck[slot] is null
      or jsonb_typeof(p_input->'yes') is distinct from 'boolean' then raise exception 'stale_vote'; end if;
    update public.night_members set votes=array_append(votes,(p_input->>'yes')::boolean)
      where id=me.id returning * into me;
    if (select count(*) from public.night_members where room=p_code and votes[slot])>=threshold then
      update public.night_rooms set phase='matched', winner=r.deck[slot] where code=p_code returning * into r;
    elsif not exists (select from public.night_members where room=p_code and cardinality(votes)<cardinality(r.deck)) then
      update public.night_rooms set phase='finished' where code=p_code returning * into r;
    end if;
  end if;

  select jsonb_agg(jsonb_build_object('nickname',nickname,'host',coalesce(account=r.host_id,false))
    order by joined_at) into people from public.night_members where room=p_code;
  select coalesce(jsonb_agg(jsonb_build_object('tmdbId',m.tmdb_movie_id,'title',m.title,'year',m.year,
      'director',m.director,'genre',m.genre,'mpaRating',m.mpa_rating,'posterUrl',m.poster_url,
      'synopsis',coalesce(m.synopsis,'')) order by d.ord),'[]'::jsonb)
    into cards
    from unnest(case when r.winner is not null then array[r.winner]
      else r.deck[cardinality(me.votes)+1:cardinality(me.votes)+4] end)
    with ordinality d(movie,ord) join public.movies_cache m on m.tmdb_movie_id=d.movie;
  return jsonb_build_object('phase',r.phase,'code',r.code,'host',is_host,'nickname',me.nickname,
    'players',people,'rule',r.rule,'threshold',threshold,'ratings',r.ratings,'genres',r.genres,
    'total',cardinality(r.deck),'voted',cardinality(me.votes),'cards',cards);
end;
$$;
revoke all on function public.night_step(text,text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.night_step(text,text,uuid,text,jsonb) to service_role;

-- A new account can claim only ballots made in its browser before signup.
-- Keep the ballot itself, even if a majority chose a movie this guest declined.
create function public.claim_night_choices(p_secret text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  person uuid := auth.uid();
  created timestamptz;
  seat record;
  i integer;
  claimed integer := 0;
begin
  if person is null or p_secret is null or length(p_secret)<>64 then raise exception 'unauthorized'; end if;
  select created_at into created from auth.users where id=person;
  for seat in
    select m.id,m.votes,r.deck,r.winner from public.night_members m
    join public.night_rooms r on r.code=m.room
    where m.guest_hash=encode(sha256(convert_to(p_secret,'UTF8')),'hex')
      and m.joined_at <= created and m.joined_at > now()-interval '30 days'
      and not exists (select from public.night_members a where a.room=m.room and a.account=person)
    order by m.joined_at desc for update of m
  loop
    update public.night_members set account=person,guest_hash=null where id=seat.id;
    if seat.winner is not null then
      perform public.import_trial_action(gen_random_uuid(),seat.winner,'want_to_watch');
    end if;
    for i in 1..cardinality(seat.votes) loop
      if seat.deck[i] is distinct from seat.winner then
        perform public.import_trial_action(gen_random_uuid(),seat.deck[i],
          (case when seat.votes[i] then 'want_to_watch' else 'not_interested' end)::public.swipe_action);
      end if;
    end loop;
    claimed := claimed + 1;
  end loop;
  return claimed;
end;
$$;
revoke all on function public.claim_night_choices(text) from public,anon,service_role;
grant execute on function public.claim_night_choices(text) to authenticated;
notify pgrst, 'reload schema';
