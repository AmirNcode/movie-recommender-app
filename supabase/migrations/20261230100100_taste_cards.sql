-- ── get_taste_entries ────────────────────────────────────────────────────────
-- What the caller rated or passed on, newest first, for their taste card.
-- "seen" counts every rating. "entries" is capped, with ratings and passes
-- counted apart, so that no number of passes can push out a rating. One JSON
-- value, because a result set stops at 1,000 rows. A movie without any details
-- counts as seen but has nothing to show, so it is not an entry.
create function public.get_taste_entries() returns jsonb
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

  return (
    with newest as (
      (
        select s.tmdb_movie_id, s.latest_action, s.score, s.updated_at
        from public.swipe_states s
        where s.user_id = v_user_id and s.latest_action in ('disliked', 'meh', 'watched', 'loved')
        order by s.updated_at desc, s.tmdb_movie_id desc
        limit 3000
      )
      union all
      (
        select s.tmdb_movie_id, s.latest_action, s.score, s.updated_at
        from public.swipe_states s
        where s.user_id = v_user_id and s.latest_action = 'not_interested'
        order by s.updated_at desc, s.tmdb_movie_id desc
        limit 3000
      )
    )
    select jsonb_build_object(
      'seen', (
        select count(*) from public.swipe_states s
        where s.user_id = v_user_id and s.latest_action in ('disliked', 'meh', 'watched', 'loved')
      ),
      'entries', coalesce(
        jsonb_agg(
          jsonb_build_object(
            'title', d.title,
            'year', nullif(d.year, 0),
            'director', d.director,
            'genre', d.genre,
            'posterUrl', d.poster_url,
            -- The app before this one saves a new rating without its score, which
            -- leaves the score of the rating before it.
            'action', case
              when n.latest_action::text = case when n.score < 2 then 'disliked' when n.score < 3 then 'meh'
                                                when n.score <= 4 then 'watched' when n.score <= 5 then 'loved' end
              then to_jsonb(n.score)
              else to_jsonb(n.latest_action)
            end
          )
          order by n.updated_at desc, n.tmdb_movie_id
        ),
        '[]'::jsonb
      )
    )
    from newest n
    cross join lateral (
      select found_in.*
      from (
        select 1 as preference, mc.title, mc.year, mc.director, mc.genre, mc.poster_url
        from public.movies_cache mc
        where mc.tmdb_movie_id = n.tmdb_movie_id
        union all
        (
          select 2, e.movie_title, e.movie_year, e.movie_director, e.movie_genre, e.poster_url
          from public.swipe_events e
          where e.user_id = v_user_id and e.tmdb_movie_id = n.tmdb_movie_id and e.movie_title is not null
          order by e.created_at desc
          limit 1
        )
      ) as found_in
      order by found_in.preference
      limit 1
    ) d
  );
end;
$$;

revoke all on function public.get_taste_entries() from public, anon, authenticated;
grant execute on function public.get_taste_entries() to authenticated;

-- ── taste_cards ──────────────────────────────────────────────────────────────
-- The one card a person shares, as it looked when they shared it. Only the
-- server reads or writes it, so nobody can list cards or see whose they are.
-- "revision" changes with every save. It is in the public link, so chat apps
-- fetch a new picture, and it stops a late save from undoing a removal. For the
-- same reason a removal keeps the row, without its card and under a new id.
create table public.taste_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users on delete cascade,
  card jsonb check (octet_length(card::text) <= 8000),
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now()
);

alter table public.taste_cards enable row level security;
revoke all on public.taste_cards from public, anon, authenticated;
grant select, insert, update, delete on public.taste_cards to service_role;
