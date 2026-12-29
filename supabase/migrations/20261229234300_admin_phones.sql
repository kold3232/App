-- Phones that get the team's alerts, whoever is signed in on them.
--
-- push_tokens says who is using a phone right now, and signing in as somebody
-- else moves the phone to that account. So an admin who signed in as a customer
-- to look at a new business stopped hearing about everything else. This keeps
-- the phone on the team's list until it is switched off.
--
-- Only an admin's own sign-in can add a phone, and taking somebody out of
-- public.admins takes their phones with them.
create table public.admin_devices (
  token text primary key,
  admin_id uuid not null references public.admins (id) on delete cascade,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index admin_devices_admin_id_idx on public.admin_devices (admin_id);

alter table public.admin_devices enable row level security;
revoke all on public.admin_devices from public, anon, authenticated;
grant select, delete on public.admin_devices to authenticated;
grant all on public.admin_devices to service_role;

create policy "Admins can see their own phones"
  on public.admin_devices for select
  using (auth.uid() = admin_id);

-- For a phone that has been lost, sold or handed down.
create policy "Admins can remove their own phones"
  on public.admin_devices for delete
  using (auth.uid() = admin_id);

-- As before, plus the last statement. It runs in the database so the version of
-- the app already on phones does it too.
create or replace function public.register_push_token(p_token text, p_platform text default 'ios')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in.';
  end if;
  insert into public.push_tokens (token, user_id, platform)
  values (p_token, auth.uid(), coalesce(p_platform, 'ios'))
  on conflict (token) do update
    set user_id = auth.uid(),
        platform = coalesce(p_platform, 'ios'),
        updated_at = now();

  -- Opening the app again must not undo an admin switching this off. A
  -- different admin on the same phone starts afresh.
  insert into public.admin_devices (token, admin_id)
  select p_token, a.id from public.admins a where a.id = auth.uid()
  on conflict (token) do update
    set enabled = case when admin_devices.admin_id = excluded.admin_id then admin_devices.enabled else true end,
        admin_id = excluded.admin_id,
        updated_at = now();
end $$;

create function public.set_admin_device(p_token text, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.admins a where a.id = auth.uid()) then
    raise exception 'Admins only.';
  end if;
  insert into public.admin_devices (token, admin_id, enabled)
  values (p_token, auth.uid(), p_enabled)
  on conflict (token) do update
    set admin_id = excluded.admin_id, enabled = excluded.enabled, updated_at = now();
end $$;
revoke execute on function public.set_admin_device(text, boolean) from public, anon;
grant execute on function public.set_admin_device(text, boolean) to authenticated;

-- Phones an admin is signed in on today.
insert into public.admin_devices (token, admin_id)
select t.token, t.user_id from public.push_tokens t join public.admins a on a.id = t.user_id;
