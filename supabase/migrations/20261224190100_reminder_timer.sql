-- Turns on the hourly reminder to businesses that have not answered a request.
--
-- Until now this was supabase/cron/nudge-stale-requests.sql, run by hand with
-- the service role key pasted in. The database now makes its own key for the
-- timer, which nobody ever sees or copies, and the function checks it back
-- against the database. If the old one was already set up, this replaces it:
-- it has the same name.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
end $$;

-- Not in public, so the app's own access to the database cannot reach it.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.timer_keys (
  name text primary key,
  key text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
alter table private.timer_keys enable row level security;
revoke all on private.timer_keys from public, anon, authenticated;
insert into private.timer_keys (name) values ('nudge-stale-requests') on conflict (name) do nothing;

create or replace function public.is_timer_key(p_name text, p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.timer_keys t where t.name = p_name and t.key = p_key);
$$;
revoke all on function public.is_timer_key(text, text) from public, anon, authenticated;
grant execute on function public.is_timer_key(text, text) to service_role;

-- 17 minutes past, to stay out of the way of everything that runs on the hour.
select cron.schedule(
  'nudge-stale-requests',
  '17 * * * *',
  $timer$
  select net.http_post(
    url := 'https://fdrzrngfvwavutmdluud.supabase.co/functions/v1/nudge-stale-requests',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-timer-key', (select key from private.timer_keys where name = 'nudge-stale-requests')
    ),
    body := '{}'::jsonb
  );
  $timer$
);
