-- Everything that was on the live database but not in this repository, copied
-- from live on 28 December 2026: chat read markers, job reports, commission
-- plans, reminders and cancellations. It had been run by hand, so a copy built
-- from the repository would have been missing it. Each part is only added where
-- it does not exist, and the functions are live's own source, so on live this
-- half changes nothing.

create table if not exists public.app_settings (
  commission_free_until timestamp with time zone,
  commission_rate_high numeric not null default 0.05,
  commission_rate_low numeric not null default 0.10,
  commission_threshold numeric not null default 1000,
  id integer not null default 1,
  updated_at timestamp with time zone not null default now()
);
alter table public.app_settings enable row level security;

create table if not exists public.chat_reads (
  last_read_at timestamp with time zone not null default now(),
  request_id uuid not null,
  user_id uuid not null
);
alter table public.chat_reads enable row level security;

create table if not exists public.job_reports (
  admin_note text not null default ''::text,
  business_id uuid,
  created_at timestamp with time zone not null default now(),
  customer_id uuid not null,
  details text not null default ''::text,
  id uuid not null default gen_random_uuid(),
  kind text not null,
  reason text not null default ''::text,
  request_id uuid not null,
  resolved_at timestamp with time zone,
  status text not null default 'open'::text
);
alter table public.job_reports enable row level security;

alter table public.business_documents
  add column if not exists expires_on date;

alter table public.business_listings
  add column if not exists commission_rate numeric,
  add column if not exists commission_rate_high numeric,
  add column if not exists commission_threshold numeric;

alter table public.businesses
  add column if not exists commission_due_since date,
  add column if not exists commission_free_until timestamp with time zone,
  add column if not exists commission_plan_until timestamp with time zone,
  add column if not exists commission_rate numeric,
  add column if not exists commission_rate_high numeric,
  add column if not exists commission_threshold numeric,
  add column if not exists paused_reason text,
  add column if not exists vetting_waived boolean not null default false;

alter table public.category_overrides
  add column if not exists description text,
  add column if not exists icon text,
  add column if not exists name text,
  add column if not exists needs_certificate boolean;

alter table public.commission_payments
  add column if not exists method text not null default 'checkout'::text,
  add column if not exists stripe_charge_id text;

alter table public.service_requests
  add column if not exists cancelled_by text,
  add column if not exists completed_at timestamp with time zone,
  add column if not exists reminder_sent_at timestamp with time zone,
  add column if not exists review_nudged_at timestamp with time zone;

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.app_settings'::regclass and conname = 'app_settings_pkey') then
    alter table public.app_settings add constraint app_settings_pkey PRIMARY KEY (id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.chat_reads'::regclass and conname = 'chat_reads_pkey') then
    alter table public.chat_reads add constraint chat_reads_pkey PRIMARY KEY (request_id, user_id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.job_reports'::regclass and conname = 'job_reports_pkey') then
    alter table public.job_reports add constraint job_reports_pkey PRIMARY KEY (id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.app_settings'::regclass and conname = 'app_settings_commission_rate_high_check') then
    alter table public.app_settings add constraint app_settings_commission_rate_high_check CHECK (((commission_rate_high >= (0)::numeric) AND (commission_rate_high <= 0.5)));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.app_settings'::regclass and conname = 'app_settings_commission_rate_low_check') then
    alter table public.app_settings add constraint app_settings_commission_rate_low_check CHECK (((commission_rate_low >= (0)::numeric) AND (commission_rate_low <= 0.5)));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.app_settings'::regclass and conname = 'app_settings_commission_threshold_check') then
    alter table public.app_settings add constraint app_settings_commission_threshold_check CHECK ((commission_threshold >= (0)::numeric));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.app_settings'::regclass and conname = 'app_settings_id_check') then
    alter table public.app_settings add constraint app_settings_id_check CHECK ((id = 1));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.business_listings'::regclass and conname = 'business_listings_commission_rate_check') then
    alter table public.business_listings add constraint business_listings_commission_rate_check CHECK (((commission_rate IS NULL) OR ((commission_rate >= (0)::numeric) AND (commission_rate <= 0.5))));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.business_listings'::regclass and conname = 'business_listings_commission_rate_high_check') then
    alter table public.business_listings add constraint business_listings_commission_rate_high_check CHECK (((commission_rate_high IS NULL) OR ((commission_rate_high >= (0)::numeric) AND (commission_rate_high <= 0.5))));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.business_listings'::regclass and conname = 'business_listings_commission_threshold_check') then
    alter table public.business_listings add constraint business_listings_commission_threshold_check CHECK (((commission_threshold IS NULL) OR (commission_threshold >= (0)::numeric)));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.businesses'::regclass and conname = 'businesses_commission_rate_check') then
    alter table public.businesses add constraint businesses_commission_rate_check CHECK (((commission_rate IS NULL) OR ((commission_rate >= (0)::numeric) AND (commission_rate <= 0.5))));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.businesses'::regclass and conname = 'businesses_commission_rate_high_check') then
    alter table public.businesses add constraint businesses_commission_rate_high_check CHECK (((commission_rate_high IS NULL) OR ((commission_rate_high >= (0)::numeric) AND (commission_rate_high <= 0.5))));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.businesses'::regclass and conname = 'businesses_commission_threshold_check') then
    alter table public.businesses add constraint businesses_commission_threshold_check CHECK (((commission_threshold IS NULL) OR (commission_threshold >= (0)::numeric)));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.job_reports'::regclass and conname = 'job_reports_kind_check') then
    alter table public.job_reports add constraint job_reports_kind_check CHECK ((kind = ANY (ARRAY['no_show'::text, 'problem'::text])));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.job_reports'::regclass and conname = 'job_reports_status_check') then
    alter table public.job_reports add constraint job_reports_status_check CHECK ((status = ANY (ARRAY['open'::text, 'upheld'::text, 'dismissed'::text, 'resolved'::text])));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.service_requests'::regclass and conname = 'service_requests_cancelled_by_check') then
    alter table public.service_requests add constraint service_requests_cancelled_by_check CHECK ((cancelled_by = ANY (ARRAY['customer'::text, 'business'::text, 'admin'::text])));
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.chat_reads'::regclass and conname = 'chat_reads_request_id_fkey') then
    alter table public.chat_reads add constraint chat_reads_request_id_fkey FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.chat_reads'::regclass and conname = 'chat_reads_user_id_fkey') then
    alter table public.chat_reads add constraint chat_reads_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.job_reports'::regclass and conname = 'job_reports_business_id_fkey') then
    alter table public.job_reports add constraint job_reports_business_id_fkey FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.job_reports'::regclass and conname = 'job_reports_customer_id_fkey') then
    alter table public.job_reports add constraint job_reports_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.job_reports'::regclass and conname = 'job_reports_request_id_fkey') then
    alter table public.job_reports add constraint job_reports_request_id_fkey FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE;
  end if;
end $$;

create index if not exists job_reports_business_idx ON public.job_reports USING btree (business_id);
create unique index if not exists job_reports_one_open ON public.job_reports USING btree (request_id, kind) WHERE (status = 'open'::text);
create index if not exists job_reports_open_idx ON public.job_reports USING btree (status) WHERE (status = 'open'::text);

insert into public.app_settings (id) values (1) on conflict (id) do nothing;

CREATE OR REPLACE FUNCTION public.commission_plan_for(p_listing_id uuid, p_requested_at timestamp with time zone DEFAULT now())
 RETURNS TABLE(rate_low numeric, threshold numeric, rate_high numeric, free boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select
    case when ended then s.commission_rate_low
         else coalesce(l.commission_rate, b.commission_rate, s.commission_rate_low) end,
    case when ended then s.commission_threshold
         else coalesce(l.commission_threshold, b.commission_threshold, s.commission_threshold) end,
    case when ended then s.commission_rate_high
         else coalesce(l.commission_rate_high, b.commission_rate_high, s.commission_rate_high) end,
    coalesce(b.commission_free_until, s.commission_free_until) is not null
      and coalesce(p_requested_at, now()) < coalesce(b.commission_free_until, s.commission_free_until)
  from public.business_listings l
  join public.businesses b on b.id = l.business_id
  cross join public.app_settings s
  cross join lateral (
    select b.commission_plan_until is not null
       and coalesce(p_requested_at, now()) >= b.commission_plan_until as ended
  ) e
  where l.id = p_listing_id and s.id = 1
$function$;

CREATE OR REPLACE FUNCTION public.commission_rate_for(p_listing_id uuid, p_job_value numeric, p_requested_at timestamp with time zone DEFAULT now())
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when p.free then 0
    when coalesce(p_job_value, 0) <= 0 then p.rate_low
    else (
      p.rate_low * least(p_job_value, p.threshold)
      + p.rate_high * greatest(p_job_value - p.threshold, 0)
    ) / p_job_value
  end
  from public.commission_plan_for(p_listing_id, p_requested_at) p
$function$;

CREATE OR REPLACE FUNCTION public.commission_owed_items(p_business_id uuid)
 RETURNS TABLE(request_id uuid, case_number bigint, job_value numeric, commission numeric, owed numeric, completed_at timestamp with time zone, listing_id uuid, listing_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select r.id,
         r.case_number,
         r.job_value,
         r.commission,
         round(greatest(0, coalesce(r.commission, 0) - coalesce((
           select sum(p.commission) from public.job_payments p
           where p.request_id = r.id and p.status = 'paid'
         ), 0)), 2) as owed,
         r.completed_at,
         l.id,
         l.name
  from public.service_requests r
  join public.business_listings l on l.id = r.listing_id
  where l.business_id = p_business_id
    and r.status = 'completed'
    and r.commission_paid = false
    and coalesce(r.commission, 0) > 0
$function$;

CREATE OR REPLACE FUNCTION public.available_slots(p_listing_id uuid, p_days integer DEFAULT NULL::integer)
 RETURNS TABLE(slot_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  l record;
  d date;
  horizon int;
  step interval;
  day_start timestamptz;
  day_end timestamptz;
  t timestamptz;
begin
  select business_id, live_booking_enabled, booking_days, booking_start_minute,
         booking_end_minute, booking_slot_minutes, booking_horizon_days
    into l
    from public.business_listings
   where id = p_listing_id;

  if not found or not l.live_booking_enabled then
    return;
  end if;
  if l.booking_days is null or array_length(l.booking_days, 1) is null then
    return;
  end if;

  horizon := least(coalesce(p_days, l.booking_horizon_days), 60);
  step := make_interval(mins => l.booking_slot_minutes);

  for d in select generate_series(current_date, current_date + horizon, interval '1 day')::date loop
    if not (extract(isodow from d)::int = any(l.booking_days)) then
      continue;
    end if;

    -- Built from local wall-clock minutes so 10:00 stays 10:00 across the
    -- summer/winter clock change.
    day_start := (d::timestamp + make_interval(mins => l.booking_start_minute)) at time zone 'Europe/Gibraltar';
    day_end := (d::timestamp + make_interval(mins => l.booking_end_minute)) at time zone 'Europe/Gibraltar';

    t := day_start;
    while t + step <= day_end loop
      if t > now()
         and not exists (
           -- Any listing of the same business: one team, one diary.
           select 1 from public.service_requests r
             join public.business_listings ol on ol.id = r.listing_id
            where ol.business_id = l.business_id
              and r.scheduled_for is not null
              and r.status <> 'declined'
              and tstzrange(r.scheduled_for, r.scheduled_for + step) && tstzrange(t, t + step)
         )
         and not exists (
           select 1 from public.calendar_entries c
            where c.business_id = l.business_id
              and tstzrange(c.starts_at, c.ends_at) && tstzrange(t, t + step)
         )
      then
        slot_at := t;
        return next;
      end if;
      t := t + step;
    end loop;
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION public.clear_pause_on_reinstate()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if new.business_status = 'active' and old.business_status = 'suspended' then
    new.paused_reason := null;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.commission_for(p_listing_id uuid, p_job_value numeric, p_requested_at timestamp with time zone DEFAULT now())
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when p.free then 0
    else round(
      p.rate_low * least(greatest(coalesce(p_job_value, 0), 0), p.threshold)
      + p.rate_high * greatest(coalesce(p_job_value, 0) - p.threshold, 0),
      2)
  end
  from public.commission_plan_for(p_listing_id, p_requested_at) p
$function$;

CREATE OR REPLACE FUNCTION public.commission_plan(p_business_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  target uuid := coalesce(p_business_id, auth.uid());
  is_admin boolean := exists (select 1 from public.admins a where a.id = auth.uid());
  ended boolean;
  result jsonb;
begin
  if target is null or (auth.uid() is not null and target <> auth.uid() and not is_admin) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;

  select b.commission_plan_until is not null and now() >= b.commission_plan_until
    into ended from public.businesses b where b.id = target;

  select jsonb_build_object(
    'rate_low',   case when ended then s.commission_rate_low  else coalesce(b.commission_rate, s.commission_rate_low) end,
    'threshold',  case when ended then s.commission_threshold else coalesce(b.commission_threshold, s.commission_threshold) end,
    'rate_high',  case when ended then s.commission_rate_high else coalesce(b.commission_rate_high, s.commission_rate_high) end,
    'is_standard', ended or (b.commission_rate is null and b.commission_threshold is null and b.commission_rate_high is null),
    'plan_until', case when ended then null else b.commission_plan_until end,
    'standard', jsonb_build_object(
      'rate_low', s.commission_rate_low,
      'threshold', s.commission_threshold,
      'rate_high', s.commission_rate_high),
    'listings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'listing_id', l.id,
        'name', l.name,
        'rate_low', l.commission_rate,
        'threshold', l.commission_threshold,
        'rate_high', l.commission_rate_high) order by l.created_at)
      from public.business_listings l
      where l.business_id = target
        and not ended
        and (l.commission_rate is not null or l.commission_threshold is not null or l.commission_rate_high is not null)
    ), '[]'::jsonb)
  )
  into result
  from public.businesses b
  cross join public.app_settings s
  where b.id = target and s.id = 1;

  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.commission_summary(p_business_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  target uuid := coalesce(p_business_id, auth.uid());
  is_admin boolean := exists (select 1 from public.admins a where a.id = auth.uid());
  result jsonb;
begin
  if target is null or (auth.uid() is not null and target <> auth.uid() and not is_admin) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;

  select jsonb_build_object(
    'rate', b.commission_rate,
    'free_until', coalesce(b.commission_free_until, s.commission_free_until),
    'own_free_until', b.commission_free_until,
    'due_since', b.commission_due_since,
    'paused', b.business_status = 'suspended' and b.paused_reason = 'commission',
    'owed', coalesce((select sum(i.owed) from public.commission_owed_items(target) i where i.owed > 0), 0),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('request_id', i.request_id, 'case_number', i.case_number,
                                          'job_value', i.job_value, 'owed', i.owed,
                                          'listing_name', i.listing_name) order by i.completed_at)
      from public.commission_owed_items(target) i where i.owed > 0), '[]'::jsonb),
    'card_commission', coalesce((
      select sum(p.commission) from public.job_payments p
      join public.service_requests r on r.id = p.request_id
      join public.business_listings l on l.id = r.listing_id
      where l.business_id = target and p.status = 'paid'), 0),
    'cash_commission_paid', coalesce((
      select sum(c.amount) from public.commission_payments c
      where c.business_id = target and c.status = 'paid'), 0),
    'strikes', (select count(*) from public.job_reports jr
                where jr.business_id = target and jr.kind = 'no_show' and jr.status = 'upheld'),
    'listings', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id,
        'name', l.name,
        'rate', l.commission_rate,
        'status', l.listing_status,
        'jobs', (select count(*) from public.service_requests r where r.listing_id = l.id and r.status = 'completed'),
        'job_value', coalesce((select sum(r.job_value) from public.service_requests r
                               where r.listing_id = l.id and r.status = 'completed'), 0),
        'month_value', coalesce((select sum(r.job_value) from public.service_requests r
                                 where r.listing_id = l.id and r.status = 'completed'
                                   and r.completed_at >= date_trunc('month', now())), 0)
      ) order by l.created_at)
      from public.business_listings l where l.business_id = target), '[]'::jsonb)
  )
  into result
  from public.businesses b
  left join public.app_settings s on s.id = 1
  where b.id = target;

  return result;
end $function$;

CREATE OR REPLACE FUNCTION public.guard_business_commission_plan()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is not null and not exists (select 1 from public.admins a where a.id = auth.uid()) then
    if tg_op = 'INSERT' then
      new.commission_rate := null;
      new.commission_threshold := null;
      new.commission_rate_high := null;
      new.commission_plan_until := null;
    else
      new.commission_rate := old.commission_rate;
      new.commission_threshold := old.commission_threshold;
      new.commission_rate_high := old.commission_rate_high;
      new.commission_plan_until := old.commission_plan_until;
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.guard_business_free_until()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is not null and not exists (select 1 from public.admins a where a.id = auth.uid()) then
    new.commission_free_until := case when tg_op = 'INSERT' then null else old.commission_free_until end;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.guard_listing_commission_plan()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is not null and not exists (select 1 from public.admins a where a.id = auth.uid()) then
    if tg_op = 'INSERT' then
      new.commission_rate := null;
      new.commission_threshold := null;
      new.commission_rate_high := null;
    else
      new.commission_rate := old.commission_rate;
      new.commission_threshold := old.commission_threshold;
      new.commission_rate_high := old.commission_rate_high;
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.guard_request_cancellation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if auth.uid() is not null and not exists (select 1 from public.admins a where a.id = auth.uid()) then
    new.cancelled_at := old.cancelled_at;
    new.cancelled_by := old.cancelled_by;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.job_reports_fill()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  select l.business_id into new.business_id
  from public.service_requests r
  join public.business_listings l on l.id = r.listing_id
  where r.id = new.request_id;
  if auth.uid() is not null and not exists (select 1 from public.admins a where a.id = auth.uid()) then
    new.status := 'open';
    new.admin_note := '';
    new.resolved_at := null;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.mark_chat_read(p_request_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (
    select 1 from public.service_requests r
    left join public.business_listings l on l.id = r.listing_id
    where r.id = p_request_id and (r.customer_id = auth.uid() or l.business_id = auth.uid())
  ) then
    return;
  end if;
  insert into public.chat_reads (request_id, user_id, last_read_at)
  values (p_request_id, auth.uid(), now())
  on conflict (request_id, user_id) do update set last_read_at = excluded.last_read_at;
end $function$;

CREATE OR REPLACE FUNCTION public.my_chat_threads()
 RETURNS TABLE(request_id uuid, last_message_at timestamp with time zone, last_message_text text, last_message_kind text, last_sender text, unread_count bigint, other_last_read_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with mine as (
    select r.id, r.customer_id, l.business_id,
           case when r.customer_id = auth.uid() then 'customer' else 'business' end as me
    from public.service_requests r
    join public.business_listings l on l.id = r.listing_id
    where r.customer_id = auth.uid() or l.business_id = auth.uid()
  )
  select
    m.id,
    last.created_at,
    last.text,
    last.kind,
    last.sender,
    (select count(*) from public.chat_messages c
      where c.request_id = m.id
        and c.sender <> m.me
        and c.created_at > coalesce(my_read.last_read_at, '-infinity'::timestamptz)),
    other_read.last_read_at
  from mine m
  join lateral (
    select c.created_at, c.text, c.kind, c.sender
    from public.chat_messages c
    where c.request_id = m.id
    order by c.created_at desc
    limit 1
  ) last on true
  left join public.chat_reads my_read on my_read.request_id = m.id and my_read.user_id = auth.uid()
  left join public.chat_reads other_read
    on other_read.request_id = m.id
   and other_read.user_id = case when m.me = 'customer' then m.business_id else m.customer_id end
  order by last.created_at desc
$function$;

CREATE OR REPLACE FUNCTION public.set_free_month_on_approval()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  launch_free timestamptz;
begin
  if new.application_status = 'approved'
     and old.application_status is distinct from 'approved'
     and new.commission_free_until is null then
    select commission_free_until into launch_free from public.app_settings where id = 1;
    if launch_free is not null then
      new.commission_free_until := greatest(launch_free, now() + interval '1 month');
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.set_request_commission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.job_value is not null
     and (new.job_value is distinct from old.job_value
          or (new.status = 'completed' and old.status is distinct from 'completed')) then
    new.commission := round(
      new.job_value * coalesce(public.commission_rate_for(new.listing_id, new.job_value, new.created_at), 0.10),
      2
    );
  elsif auth.uid() is not null
        and not exists (select 1 from public.admins a where a.id = auth.uid()) then
    -- Nobody but the database (or an admin) changes the commission on its own.
    new.commission := old.commission;
  end if;
  if new.status = 'completed' and old.status is distinct from 'completed' then
    new.completed_at := now();
  end if;
  return new;
end $function$;

revoke all on function public.commission_owed_items(uuid) from public, anon, authenticated;
grant execute on function public.commission_owed_items(uuid) to service_role;

do $$ begin
  if not exists (select 1 from pg_policy where polrelid = 'public.app_settings'::regclass and polname = 'Admins can update app settings') then
    create policy "Admins can update app settings" on public.app_settings for update
      using ((EXISTS ( SELECT 1 FROM admins a WHERE (a.id = auth.uid()))));
  end if;
  if not exists (select 1 from pg_policy where polrelid = 'public.app_settings'::regclass and polname = 'Anyone can read app settings') then
    create policy "Anyone can read app settings" on public.app_settings for select
      using (true);
  end if;
  if not exists (select 1 from pg_policy where polrelid = 'public.chat_reads'::regclass and polname = 'People manage their own read markers') then
    create policy "People manage their own read markers" on public.chat_reads for all
      using ((user_id = auth.uid()))
      with check ((user_id = auth.uid()));
  end if;
  if not exists (select 1 from pg_policy where polrelid = 'public.job_reports'::regclass and polname = 'Admins see all reports') then
    create policy "Admins see all reports" on public.job_reports for select
      using ((EXISTS ( SELECT 1 FROM admins a WHERE (a.id = auth.uid()))));
  end if;
  if not exists (select 1 from pg_policy where polrelid = 'public.job_reports'::regclass and polname = 'Admins update reports') then
    create policy "Admins update reports" on public.job_reports for update
      using ((EXISTS ( SELECT 1 FROM admins a WHERE (a.id = auth.uid()))));
  end if;
  if not exists (select 1 from pg_policy where polrelid = 'public.job_reports'::regclass and polname = 'Customers report their own jobs') then
    create policy "Customers report their own jobs" on public.job_reports for insert
      with check (((customer_id = auth.uid()) AND (EXISTS ( SELECT 1 FROM service_requests r WHERE ((r.id = job_reports.request_id) AND (r.customer_id = auth.uid()))))));
  end if;
  if not exists (select 1 from pg_policy where polrelid = 'public.job_reports'::regclass and polname = 'Customers see their own reports') then
    create policy "Customers see their own reports" on public.job_reports for select
      using ((customer_id = auth.uid()));
  end if;
end $$;

create or replace trigger guard_listing_commission_plan BEFORE INSERT OR UPDATE ON public.business_listings FOR EACH ROW EXECUTE FUNCTION guard_listing_commission_plan();
create or replace trigger businesses_clear_pause BEFORE UPDATE ON public.businesses FOR EACH ROW EXECUTE FUNCTION clear_pause_on_reinstate();
create or replace trigger businesses_free_month BEFORE UPDATE ON public.businesses FOR EACH ROW EXECUTE FUNCTION set_free_month_on_approval();
create or replace trigger guard_business_commission_plan BEFORE INSERT OR UPDATE ON public.businesses FOR EACH ROW EXECUTE FUNCTION guard_business_commission_plan();
create or replace trigger guard_business_free_until BEFORE INSERT OR UPDATE ON public.businesses FOR EACH ROW EXECUTE FUNCTION guard_business_free_until();
create or replace trigger job_reports_fill BEFORE INSERT ON public.job_reports FOR EACH ROW EXECUTE FUNCTION job_reports_fill();
create or replace trigger service_requests_guard_cancellation BEFORE UPDATE ON public.service_requests FOR EACH ROW EXECUTE FUNCTION guard_request_cancellation();
create or replace trigger service_requests_set_commission BEFORE UPDATE ON public.service_requests FOR EACH ROW EXECUTE FUNCTION set_request_commission();

-- ---------------------------------------------------------------------------
-- From here on, live does change: four places where the above did not fit with
-- what is in the app now.

-- 1. Nobody owes commission at launch. The card payment already takes £0, but
-- the database was still writing 10% on every finished job, so businesses were
-- told they would get £90 of £100 and RockServ was shown money it was never
-- going to be paid. This is the database's half of the same switch as
-- COMMISSION_FREE_AT_LAUNCH in create-job-payment and AppContext: change all
-- three together.
alter table public.app_settings add column if not exists commission_off boolean not null default true;
CREATE OR REPLACE FUNCTION public.commission_plan_for(p_listing_id uuid, p_requested_at timestamp with time zone DEFAULT now())
 RETURNS TABLE(rate_low numeric, threshold numeric, rate_high numeric, free boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select
    case when ended then s.commission_rate_low
         else coalesce(l.commission_rate, b.commission_rate, s.commission_rate_low) end,
    case when ended then s.commission_threshold
         else coalesce(l.commission_threshold, b.commission_threshold, s.commission_threshold) end,
    case when ended then s.commission_rate_high
         else coalesce(l.commission_rate_high, b.commission_rate_high, s.commission_rate_high) end,
    s.commission_off
      or (coalesce(b.commission_free_until, s.commission_free_until) is not null
      and coalesce(p_requested_at, now()) < coalesce(b.commission_free_until, s.commission_free_until))
  from public.business_listings l
  join public.businesses b on b.id = l.business_id
  cross join public.app_settings s
  cross join lateral (
    select b.commission_plan_until is not null
       and coalesce(p_requested_at, now()) >= b.commission_plan_until as ended
  ) e
  where l.id = p_listing_id and s.id = 1
$function$;

-- 2. These let the server ask about any business, and took "nobody is signed
-- in" to mean the server. Anybody holding the app's public key is also nobody.
revoke execute on function public.commission_summary(uuid) from public, anon;
revoke execute on function public.commission_plan(uuid) from public, anon;
revoke execute on function public.commission_plan_for(uuid, timestamptz) from public, anon;
revoke execute on function public.commission_rate_for(uuid, numeric, timestamptz) from public, anon;
revoke execute on function public.commission_for(uuid, numeric, timestamptz) from public, anon;
grant execute on function public.commission_summary(uuid), public.commission_plan(uuid),
  public.commission_plan_for(uuid, timestamptz), public.commission_rate_for(uuid, numeric, timestamptz),
  public.commission_for(uuid, numeric, timestamptz) to authenticated, service_role;

-- 3. A report about a business is a record like the job it is about, so it
-- outlives the account of the customer who made it.
alter table public.job_reports alter column customer_id drop not null;
alter table public.job_reports drop constraint if exists job_reports_customer_id_fkey;
alter table public.job_reports add constraint job_reports_customer_id_fkey
  foreign key (customer_id) references auth.users (id) on delete set null;

-- 4. available_slots now counts bookings on all of a business's listings, so
-- bookings have to be taken one at a time per business, not per listing.
create or replace function public.check_instant_booking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.type is distinct from 'instant' then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(
    'book:' || (select l.business_id from public.business_listings l where l.id = new.listing_id)::text, 0));
  if new.scheduled_for is null
     or not exists (select 1 from public.available_slots(new.listing_id) s where s.slot_at = new.scheduled_for) then
    raise exception 'That time is no longer available.';
  end if;
  return new;
end $$;
