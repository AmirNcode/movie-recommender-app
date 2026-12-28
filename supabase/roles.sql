-- Runs before the migrations on a local database only, to make an empty one
-- match what the live project had before them. `supabase db push` skips this
-- file unless it is given --include-roles; never pass that.

-- The live project was created when Supabase gave the API roles access to every
-- new table and function in public, leaving row-level security to limit it.
-- Newer versions, and so a new local database, no longer do. The migrations
-- rely on it, and the access tests mean little unless both agree.
alter default privileges for role postgres in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on sequences to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant execute on functions to anon, authenticated, service_role;

-- 20260709181905_advisor_hardening.sql revokes access to rls_auto_enable()
-- before creating it, because the live project already had that function. This
-- stand-in lets the migration run, and the migration then replaces it.
create or replace function public.rls_auto_enable() returns event_trigger
language plpgsql security definer set search_path = '' as $$
begin
end $$;
