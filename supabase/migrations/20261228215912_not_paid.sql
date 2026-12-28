-- Chasing customers who have not paid for a finished job: reminders after 1, 3
-- and 7 days, then no new requests until they do.

-- When the clock started. Only set from now on: jobs finished before this may
-- have been settled in cash, and nobody should be chased for those.
alter table public.service_requests
  add column payment_due_since timestamptz,
  add column pay_reminders_sent smallint not null default 0;

create or replace function public.keep_payment_clock()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    new.payment_due_since := now();
    new.pay_reminders_sent := 0;
  elsif new.status <> 'completed' then
    new.payment_due_since := null;
  elsif auth.uid() is not null then
    new.payment_due_since := old.payment_due_since;
    new.pay_reminders_sent := old.pay_reminders_sent;
  end if;
  return new;
end $$;
-- Named to run last, once the other rules have settled what the status is.
create trigger service_requests_z_payment_clock before update on public.service_requests
  for each row execute function public.keep_payment_clock();

-- Every finished job with money still owed. Left out: a job with a problem
-- report open, a card dispute, or a final payment that was refunded.
create or replace function public.unpaid_jobs()
returns table (
  request_id uuid, customer_id uuid, case_number bigint, company_name text, customer_name text,
  due numeric, due_since timestamptz, reminders_sent smallint, can_pay boolean
) language sql stable security definer set search_path = public as $$
  select r.id, r.customer_id, r.case_number, r.company_name, r.customer_display_name,
         r.job_value - paid.total, r.payment_due_since, r.pay_reminders_sent,
         -- Nobody is chased for a payment the business cannot take.
         b.stripe_charges_enabled and b.closed_at is null
  from public.service_requests r
  join public.business_listings l on l.id = r.listing_id
  join public.businesses b on b.id = l.business_id
  cross join lateral (
    select coalesce(sum(p.amount), 0) as total from public.job_payments p where p.request_id = r.id and p.status = 'paid'
  ) paid
  where r.status = 'completed'
    and r.payment_due_since is not null
    and r.job_value - paid.total >= 0.30
    and not exists (select 1 from public.job_reports j where j.request_id = r.id and j.status = 'open')
    and not exists (select 1 from public.job_payments p where p.request_id = r.id
      and (p.dispute_status is not null or (p.kind = 'final' and p.status = 'refunded')))
$$;
revoke execute on function public.unpaid_jobs() from public, anon, authenticated;
grant execute on function public.unpaid_jobs() to service_role;

-- The same list for the RockServ team's own page.
create or replace function public.admin_unpaid_jobs()
returns table (
  request_id uuid, customer_id uuid, case_number bigint, company_name text, customer_name text,
  due numeric, due_since timestamptz, reminders_sent smallint, can_pay boolean
) language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.admins a where a.id = auth.uid()) then
    raise exception 'Admins only.';
  end if;
  return query select * from public.unpaid_jobs() u order by u.due_since;
end $$;
revoke execute on function public.admin_unpaid_jobs() from public, anon;
grant execute on function public.admin_unpaid_jobs() to authenticated;

-- What is stopping this customer sending a new request, if anything.
create or replace function public.my_overdue_job()
returns table (request_id uuid, case_number bigint, company_name text, due numeric)
language sql stable security definer set search_path = public as $$
  select u.request_id, u.case_number, u.company_name, u.due
  from public.unpaid_jobs() u
  where u.customer_id = auth.uid() and u.can_pay and u.due_since <= now() - interval '7 days'
  order by u.due_since limit 1
$$;
revoke execute on function public.my_overdue_job() from public, anon;
grant execute on function public.my_overdue_job() to authenticated;

create or replace function public.guard_unpaid_customer()
returns trigger language plpgsql set search_path = public as $$
declare
  owed record;
begin
  new.payment_due_since := null;
  new.pay_reminders_sent := 0;
  if auth.uid() is null then
    return new;
  end if;
  select * into owed from public.my_overdue_job();
  if found then
    raise exception 'You still owe £% to % for Case #%. Pay it in My Requests, then you can send new requests.',
      to_char(owed.due, 'FM999999990.00'), owed.company_name, owed.case_number;
  end if;
  return new;
end $$;
create trigger service_requests_guard_unpaid before insert on public.service_requests
  for each row execute function public.guard_unpaid_customer();
