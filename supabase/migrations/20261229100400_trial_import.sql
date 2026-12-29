-- Serialize the skip check with regular swipes, including from another tab.
create function public.import_trial_action(p_op_id uuid,p_tmdb_movie_id integer,p_action public.swipe_action)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  person uuid := auth.uid();
begin
  if person is null then raise exception 'Unauthorized'; end if;
  perform pg_advisory_xact_lock(hashtextextended(person::text || ':' || p_tmdb_movie_id, 0));
  if exists(select from public.swipe_states where user_id=person and tmdb_movie_id=p_tmdb_movie_id)
    or exists(select from public.watchlists where user_id=person and tmdb_movie_id=p_tmdb_movie_id)
  then return 'skipped'; end if;
  return public.record_card_action(p_op_id,p_tmdb_movie_id,p_action);
end;
$$;
revoke all on function public.import_trial_action(uuid,integer,public.swipe_action) from public,anon,service_role;
grant execute on function public.import_trial_action(uuid,integer,public.swipe_action) to authenticated;
notify pgrst, 'reload schema';
