-- When each business is open, so customers know when to expect a reply.
-- One row per business, covering all its listings. No row means the business
-- has not said, and the app then shows nothing.
--
-- hours is a list of seven days, Monday first. A day is null when closed, or
-- [opens, closes] in minutes from midnight, Gibraltar time. [0, 1440] is all day.

create function public.opening_hours_ok(h jsonb)
returns boolean language plpgsql immutable set search_path = public as $$
declare d jsonb;
begin
  if jsonb_typeof(h) is distinct from 'array' or jsonb_array_length(h) <> 7 then return false; end if;
  for d in select value from jsonb_array_elements(h) loop
    if d = 'null'::jsonb then continue; end if;
    if jsonb_typeof(d) <> 'array' or jsonb_array_length(d) <> 2
       or jsonb_typeof(d -> 0) <> 'number' or jsonb_typeof(d -> 1) <> 'number' then return false; end if;
    if (d ->> 0)::numeric < 0 or (d ->> 1)::numeric > 1440 or (d ->> 0)::numeric >= (d ->> 1)::numeric
       or (d ->> 0)::numeric % 1 <> 0 or (d ->> 1)::numeric % 1 <> 0 then return false; end if;
  end loop;
  return true;
end $$;

create table public.business_hours (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  hours jsonb not null check (public.opening_hours_ok(hours)),
  updated_at timestamptz not null default now()
);
alter table public.business_hours enable row level security;

revoke all on public.business_hours from anon, authenticated;
grant select on public.business_hours to anon, authenticated;
grant insert (business_id, hours, updated_at), update (business_id, hours, updated_at) on public.business_hours to authenticated;

create policy "Anyone can see when open businesses are open"
  on public.business_hours for select
  using (business_id in (select public.open_business_ids()) or business_id = auth.uid());
create policy "A business sets its own hours"
  on public.business_hours for insert to authenticated with check (business_id = auth.uid());
create policy "A business changes its own hours"
  on public.business_hours for update to authenticated
  using (business_id = auth.uid()) with check (business_id = auth.uid());
