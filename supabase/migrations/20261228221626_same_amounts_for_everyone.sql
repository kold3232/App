-- One set of figures for each job, worked out here, so the customer, the
-- business and RockServ can never be shown different sums.

-- What a refund took back from each side, as Stripe did it.
alter table public.job_payments
  add column commission_refunded numeric(10, 2) not null default 0,
  add column business_refunded numeric(10, 2) not null default 0;
update public.job_payments set
  commission_refunded = round(commission * refunded_amount / amount, 2),
  business_refunded = refunded_amount - round(commission * refunded_amount / amount, 2)
where refunded_amount > 0;

-- A full refund normally takes everything back from both. Filled in at that
-- moment; stripe-webhook corrects it if Stripe did something else.
create or replace function public.fill_refunded_amount()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'refunded' then
    new.refunded_amount := new.amount;
    if tg_op = 'INSERT' or old.status <> 'refunded' then
      new.commission_refunded := new.commission;
      new.business_refunded := new.amount - new.commission;
    end if;
  end if;
  return new;
end $$;

-- price             what was agreed, or what the finished job came to
-- deposit           asked for up front, and deposit_paid what has been paid of it
-- paid              everything the customer has paid, before any refund
-- refunded          what has gone back to them
-- left_to_pay       still to come from the customer
-- commission        RockServ's share: what it has kept, plus what is to come
-- business_received what has reached the business, and business_due what is to come
-- A customer is not shown the last three.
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
      then least(d.amount, greatest(public.commission_for(j.listing_id, j.price, j.created_at) - s.fee_standing, 0)) else 0 end as amount
    from job j join sums s on s.id = j.id join due d on d.id = j.id
  )
  select j.id, j.price, case when j.quote_accepted then j.deposit_amount end, s.deposit_paid, s.paid, s.refunded, d.amount,
         case when j.sees_all then s.fee_kept + f.amount end,
         case when j.sees_all then s.received end,
         case when j.sees_all then d.amount - f.amount end,
         s.dispute
  from job j join sums s on s.id = j.id join due d on d.id = j.id join fee f on f.id = j.id
$$;
revoke execute on function public.job_money(uuid[]) from public, anon;
grant execute on function public.job_money(uuid[]) to authenticated, service_role;

-- As before, less any commission that has been given back.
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
      select sum(p.commission - p.commission_refunded) from public.job_payments p
      join public.service_requests r on r.id = p.request_id
      join public.business_listings l on l.id = r.listing_id
      where l.business_id = target and p.status in ('paid', 'refunded')), 0),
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
