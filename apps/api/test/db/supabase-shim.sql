-- Minimal stand-in for the parts of Supabase the migrations depend on, so the
-- migrations can be tested against plain Postgres in CI.
--
-- It reproduces Supabase's default exposure: the browser roles (anon, authenticated)
-- receive privileges on new public tables by default. The security tests therefore
-- prove that our migrations remove that exposure, not that the test database lacked it.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text
);

grant usage on schema public to anon, authenticated, service_role;

alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;

-- Stand-in for another application sharing the same Supabase project (production has
-- one). Created before our migrations with browser grants; tests assert it is untouched.
create table if not exists public.other_app_records (id int primary key, note text);
grant select on public.other_app_records to anon, authenticated;
