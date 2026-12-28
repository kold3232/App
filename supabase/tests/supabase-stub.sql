-- Stands in for the parts Supabase provides, so the real schema can be built
-- on an ordinary Postgres. Test use only; never run this on the live project.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);
-- Supabase reads this from the login token. Tests set it with test.login().
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select current_user::text $$;
create function auth.jwt() returns jsonb language sql stable as
  $$ select jsonb_build_object('sub', auth.uid(), 'role', current_user) $$;

create schema storage;
create table storage.buckets (id text primary key, name text, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, created_at timestamptz default now());
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;

create publication supabase_realtime;

-- Who the health check is. It can look at everything and change nothing.
create role supabase_read_only_user nologin bypassrls;
grant usage on schema public to supabase_read_only_user;
-- Who the Supabase dashboard is when it removes somebody's login.
create role supabase_auth_admin nologin;
grant usage on schema auth to supabase_auth_admin;
grant select, delete on auth.users to supabase_auth_admin;

grant usage on schema public, auth, storage to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
-- The same defaults Supabase sets: the API roles may touch tables, and row
-- level security decides which rows.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

-- Supabase's timers. Kept in a table here instead of being run.
create schema cron;
create table cron.job (jobid bigserial, jobname text unique, schedule text, command text, active boolean default true);
create function cron.schedule(name text, at text, run text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (name, at, run)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
create schema net;
create table net.sent (url text, headers jsonb);
create function net.http_post(url text, headers jsonb, body jsonb) returns bigint language sql as $$
  insert into net.sent values (url, headers); select 1::bigint $$;
