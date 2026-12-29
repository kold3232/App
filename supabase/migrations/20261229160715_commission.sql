-- Commission, ready to switch on. Standard: 10% of the first £1,000 of a job
-- and 5% of the rest. The first 20 businesses to sign are founders: 8% and 4%
-- for the 12 months after their free month, then standard.
--
-- Nothing is charged until an admin sets the launch date. From then each
-- business has a free month, from the launch or from its approval if that is
-- later. The day the customer sent the request decides whether a job is free.

alter table public.app_settings add column launch_date date;
alter table public.businesses
  add column approved_at timestamptz,
  add column founder_since timestamptz;
update public.businesses set approved_at = created_at where application_status = 'approved';
-- The admin page only ever saved a founder's first rate.
update public.businesses set commission_rate_high = 0.04, founder_since = now()
  where commission_rate = 0.08 and commission_rate_high is null;

-- The free month no longer needs filling in on approval, only the day it was.
create or replace function public.set_free_month_on_approval()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.application_status = 'approved' and new.approved_at is null then
    new.approved_at := now();
  end if;
  return new;
end $$;
create or replace trigger businesses_free_month before insert or update on public.businesses
  for each row execute function public.set_free_month_on_approval();

create or replace function public.guard_business_commission_plan()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not exists (select 1 from public.admins a where a.id = auth.uid()) then
    if tg_op = 'INSERT' then
      new.commission_rate := null;
      new.commission_threshold := null;
      new.commission_rate_high := null;
      new.commission_plan_until := null;
      new.approved_at := null;
      new.founder_since := null;
    else
      new.commission_rate := old.commission_rate;
      new.commission_threshold := old.commission_threshold;
      new.commission_rate_high := old.commission_rate_high;
      new.commission_plan_until := old.commission_plan_until;
      new.approved_at := old.approved_at;
      new.founder_since := old.founder_since;
    end if;
  end if;
  return new;
end $$;

-- When a business's free month ends, and when its own rates do. Both are empty
-- until there is a launch date to count from, unless an admin typed a date.
create function public.commission_dates(p_business uuid)
returns table (free_until timestamptz, plan_until timestamptz)
language sql stable security definer set search_path = public as $$
  select f.free_until,
         coalesce(b.commission_plan_until, case when b.founder_since is not null then
           (f.free_until at time zone 'Europe/Gibraltar' + interval '12 months') at time zone 'Europe/Gibraltar' end)
  from public.businesses b
  join public.app_settings s on s.id = 1
  cross join lateral (
    select coalesce(b.commission_free_until, case when s.launch_date is not null then
      (greatest(s.launch_date::timestamp, b.approved_at at time zone 'Europe/Gibraltar') + interval '1 month')
        at time zone 'Europe/Gibraltar' end) as free_until
  ) f
  where b.id = p_business
$$;
revoke execute on function public.commission_dates(uuid) from public, anon, authenticated;
grant execute on function public.commission_dates(uuid) to service_role;

create or replace function public.commission_plan_for(p_listing_id uuid, p_requested_at timestamptz default now())
returns table (rate_low numeric, threshold numeric, rate_high numeric, free boolean)
language sql stable security definer set search_path = public as $$
  select
    case when e.ended then s.commission_rate_low else coalesce(l.commission_rate, b.commission_rate, s.commission_rate_low) end,
    case when e.ended then s.commission_threshold else coalesce(l.commission_threshold, b.commission_threshold, s.commission_threshold) end,
    case when e.ended then s.commission_rate_high else coalesce(l.commission_rate_high, b.commission_rate_high, s.commission_rate_high) end,
    s.commission_off or s.launch_date is null or coalesce(p_requested_at, now()) < d.free_until
  from public.business_listings l
  join public.businesses b on b.id = l.business_id
  join public.app_settings s on s.id = 1
  cross join lateral public.commission_dates(b.id) d
  cross join lateral (select coalesce(coalesce(p_requested_at, now()) >= d.plan_until, false) as ended) e
  where l.id = p_listing_id
$$;

-- The rates a job was accepted on. Changing a business's rates later leaves
-- its jobs under way alone. In a table of its own because the customer can read
-- the job.
create table public.job_commission_rates (
  request_id uuid primary key references public.service_requests (id) on delete cascade,
  rate_low numeric not null,
  threshold numeric not null,
  rate_high numeric not null,
  free boolean not null,
  fixed_at timestamptz not null default now()
);
alter table public.job_commission_rates enable row level security;
create policy "Admins see the rates a job was accepted on" on public.job_commission_rates for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

create function public.fix_commission_on_acceptance()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'quote_acceptances' then
    -- Extra work stays on the rates the job started with.
    if new.extra or new.status <> 'waiting' then return null; end if;
    insert into public.job_commission_rates (request_id, rate_low, threshold, rate_high, free)
      select r.id, p.rate_low, p.threshold, p.rate_high, p.free
      from public.service_requests r cross join lateral public.commission_plan_for(r.listing_id, r.created_at) p
      where r.id = new.request_id
      on conflict (request_id) do update set rate_low = excluded.rate_low, threshold = excluded.threshold,
        rate_high = excluded.rate_high, free = excluded.free, fixed_at = now();
  else
    insert into public.job_commission_rates (request_id, rate_low, threshold, rate_high, free)
      select new.id, p.rate_low, p.threshold, p.rate_high, p.free
      from public.commission_plan_for(new.listing_id, new.created_at) p
      on conflict (request_id) do nothing;
  end if;
  return null;
end $$;
revoke execute on function public.fix_commission_on_acceptance() from public, anon, authenticated;
create trigger quote_acceptances_fix_commission after insert or update of accepted_at on public.quote_acceptances
  for each row execute function public.fix_commission_on_acceptance();
create trigger service_requests_fix_commission after update of quote_accepted on public.service_requests
  for each row when (new.quote_accepted and not old.quote_accepted) execute function public.fix_commission_on_acceptance();

-- Everything agreed before today was agreed while commission was off, and stays free.
insert into public.job_commission_rates (request_id, rate_low, threshold, rate_high, free)
  select r.id, p.rate_low, p.threshold, p.rate_high, true
  from public.service_requests r cross join lateral public.commission_plan_for(r.listing_id, r.created_at) p
  where r.quote_accepted or r.status = 'completed';

-- What RockServ takes on a job that comes to this much.
create function public.commission_for_job(p_request uuid, p_job_value numeric)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(
    (select case when j.free then 0 else round(
        j.rate_low * least(greatest(coalesce(p_job_value, 0), 0), j.threshold)
        + j.rate_high * greatest(coalesce(p_job_value, 0) - j.threshold, 0), 2) end
      from public.job_commission_rates j where j.request_id = p_request),
    (select public.commission_for(r.listing_id, p_job_value, r.created_at) from public.service_requests r where r.id = p_request))
$$;
revoke execute on function public.commission_for_job(uuid, numeric) from public, anon, authenticated;
grant execute on function public.commission_for_job(uuid, numeric) to service_role;

create or replace function public.set_request_commission()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.job_value is not null
     and (new.job_value is distinct from old.job_value
          or (new.status = 'completed' and old.status is distinct from 'completed')) then
    new.commission := coalesce(public.commission_for_job(new.id, new.job_value), 0);
  elsif auth.uid() is not null
        and not exists (select 1 from public.admins a where a.id = auth.uid()) then
    -- Nobody but the database (or an admin) changes the commission on its own.
    new.commission := old.commission;
  end if;
  if new.status = 'completed' and old.status is distinct from 'completed' then
    new.completed_at := now();
  end if;
  return new;
end $$;

-- As before, on the rates the job was accepted on.
create or replace function public.job_money(p_requests uuid[])
returns table (
  request_id uuid, price numeric, deposit numeric, deposit_paid numeric, paid numeric, refunded numeric,
  left_to_pay numeric, commission numeric, business_received numeric, business_due numeric, dispute text
) language sql stable security definer set search_path = public as $$
  with me as (
    select auth.uid() as id, auth.uid() is null or exists (select 1 from public.admins a where a.id = auth.uid()) as staff
  ), job as (
    select r.id, r.status, r.listing_id, r.created_at, r.quote_accepted, r.deposit_amount,
           coalesce(r.job_value, case when r.quote_accepted then r.quoted_amount end) as price,
           me.staff or l.business_id = me.id as sees_all
    from public.service_requests r
    join public.business_listings l on l.id = r.listing_id
    cross join me
    where r.id = any (p_requests) and (me.staff or l.business_id = me.id or r.customer_id = me.id)
  ), sums as (
    select j.id,
           coalesce(sum(p.amount), 0) as paid,
           coalesce(sum(p.refunded_amount), 0) as refunded,
           coalesce(sum(p.amount) filter (where p.status = 'paid'), 0) as standing,
           coalesce(sum(p.amount) filter (where p.status = 'paid' and p.kind = 'deposit'), 0) as deposit_paid,
           coalesce(sum(p.commission) filter (where p.status = 'paid'), 0) as fee_standing,
           coalesce(sum(p.commission - p.commission_refunded), 0) as fee_kept,
           coalesce(sum(p.amount - p.commission - p.business_refunded), 0) as received,
           coalesce(bool_or(p.kind = 'final'), false) as final_done,
           (array_agg(p.dispute_status) filter (where p.dispute_status is not null))[1] as dispute
    from job j left join public.job_payments p on p.request_id = j.id and p.status in ('paid', 'refunded')
    group by j.id
  ), due as (
    select j.id, case when j.price is null or j.status = 'declined' or s.final_done then 0 else greatest(j.price - s.standing, 0) end as amount
    from job j join sums s on s.id = j.id
  ), fee as (
    select j.id, case when d.amount > 0
      then least(d.amount, greatest(public.commission_for_job(j.id, j.price) - s.fee_standing, 0)) else 0 end as amount
    from job j join sums s on s.id = j.id join due d on d.id = j.id
  )
  select j.id, j.price, case when j.quote_accepted then j.deposit_amount end, s.deposit_paid, s.paid, s.refunded, d.amount,
         case when j.sees_all then s.fee_kept + f.amount end,
         case when j.sees_all then s.received end,
         case when j.sees_all then d.amount - f.amount end,
         s.dispute
  from job j join sums s on s.id = j.id join due d on d.id = j.id join fee f on f.id = j.id
$$;
-- An admin puts a business on the standard rates, a founder's, or its own.
create function public.set_commission_plan(p_business uuid, p_plan text, p_rate_low numeric default null, p_rate_high numeric default null, p_until date default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.admins a where a.id = auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_plan = 'founder' then
    -- One at a time, so two admins cannot both take the last place.
    perform 1 from public.app_settings where id = 1 for update;
    if (select count(*) from public.businesses b where b.founder_since is not null and b.id <> p_business) >= 20 then
      raise exception 'All 20 founder places are taken.';
    end if;
  elsif p_plan = 'custom' then
    if p_rate_low is null or p_rate_high is null or not (p_rate_low between 0 and 0.5) or not (p_rate_high between 0 and 0.5) then
      raise exception 'Both rates have to be between 0%% and 50%%.';
    end if;
  elsif p_plan is distinct from 'standard' then
    raise exception 'Unknown plan.';
  end if;
  update public.businesses set
    commission_rate = case p_plan when 'founder' then 0.08 when 'custom' then p_rate_low end,
    commission_rate_high = case p_plan when 'founder' then 0.04 when 'custom' then p_rate_high end,
    commission_threshold = null,
    commission_plan_until = case when p_plan = 'custom' then p_until::timestamp at time zone 'Europe/Gibraltar' end,
    founder_since = case when p_plan = 'founder' then coalesce(founder_since, now()) end
  where id = p_business;
end $$;
revoke execute on function public.set_commission_plan(uuid, text, numeric, numeric, date) from public, anon;
grant execute on function public.set_commission_plan(uuid, text, numeric, numeric, date) to authenticated, service_role;

-- What a business pays now and when it changes, for its own page and the admin's.
create or replace function public.commission_plan(p_business_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  target uuid := coalesce(p_business_id, auth.uid());
  is_admin boolean := exists (select 1 from public.admins a where a.id = auth.uid());
begin
  if target is null or (auth.uid() is not null and target <> auth.uid() and not is_admin) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return (
    select jsonb_build_object(
      'rate_low', case when e.ended then s.commission_rate_low else coalesce(b.commission_rate, s.commission_rate_low) end,
      'threshold', case when e.ended then s.commission_threshold else coalesce(b.commission_threshold, s.commission_threshold) end,
      'rate_high', case when e.ended then s.commission_rate_high else coalesce(b.commission_rate_high, s.commission_rate_high) end,
      'is_standard', e.ended or (b.commission_rate is null and b.commission_threshold is null and b.commission_rate_high is null),
      'founder', b.founder_since is not null and not e.ended,
      'plan_until', case when not e.ended then d.plan_until end,
      'launched', s.launch_date is not null and not s.commission_off,
      'launch_date', s.launch_date,
      'free_until', d.free_until,
      'own_free_until', b.commission_free_until,
      'founders', case when is_admin then (select count(*) from public.businesses f where f.founder_since is not null) end,
      'standard', jsonb_build_object('rate_low', s.commission_rate_low, 'threshold', s.commission_threshold, 'rate_high', s.commission_rate_high),
      'listings', coalesce((
        select jsonb_agg(jsonb_build_object('listing_id', l.id, 'name', l.name, 'rate_low', l.commission_rate,
                                            'threshold', l.commission_threshold, 'rate_high', l.commission_rate_high) order by l.created_at)
        from public.business_listings l
        where l.business_id = target and not e.ended
          and (l.commission_rate is not null or l.commission_threshold is not null or l.commission_rate_high is not null)), '[]'::jsonb))
    from public.businesses b
    join public.app_settings s on s.id = 1
    cross join lateral public.commission_dates(b.id) d
    cross join lateral (select coalesce(now() >= d.plan_until, false) as ended) e
    where b.id = target
  );
end $$;

-- From here the launch date is what decides. commission_off stays as a way to
-- stop taking it from everyone at once.
update public.app_settings set commission_off = false;
alter table public.app_settings alter column commission_off set default false;

-- A free job owes nothing, and nor does one paid for and refunded since.
create or replace function public.commission_owed_items(p_business_id uuid)
returns table (request_id uuid, case_number bigint, job_value numeric, commission numeric, owed numeric, completed_at timestamptz, listing_id uuid, listing_name text)
language sql stable security definer set search_path = public as $$
  select r.id, r.case_number, r.job_value, r.commission,
         round(greatest(0, coalesce(r.commission, 0) - coalesce((
           select sum(p.commission) from public.job_payments p
           where p.request_id = r.id and p.status = 'paid'
         ), 0)), 2),
         r.completed_at, l.id, l.name
  from public.service_requests r
  join public.business_listings l on l.id = r.listing_id
  where l.business_id = p_business_id
    and r.status = 'completed'
    and r.commission_paid = false
    and coalesce(r.commission, 0) > 0
    and not exists (select 1 from public.job_commission_rates j where j.request_id = r.id and j.free)
    and not exists (select 1 from public.job_payments p where p.request_id = r.id and p.kind = 'final' and p.status in ('paid', 'refunded'))
$$;
