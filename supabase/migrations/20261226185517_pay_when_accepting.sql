-- The customer pays the full price when they accept a quote.
--
-- Accepting and paying are one step. A quote is accepted when Stripe says the
-- money has been taken and not before, so the only thing that can accept one is
-- the server. Until then contact details stay hidden and nothing can be booked
-- in. Extra work is a new quote, paid the same way.
--
-- Jobs whose quote was accepted before this keep the old rules: paid_amount is
-- empty on those, and they are paid for when they are finished. So are instant
-- bookings, which have no quote.
alter table public.service_requests add column if not exists paid_amount numeric(10, 2);
alter table public.job_payments add column if not exists quote_id uuid references public.chat_messages (id) on delete set null;

-- 'final' is the price of the job, whichever end of it that is paid at, because
-- the app already on phones knows that word. 'extra' is a quote accepted later.
alter table public.job_payments drop constraint if exists job_payments_kind_check;
alter table public.job_payments add constraint job_payments_kind_check check (kind in ('deposit', 'final', 'extra'));
drop index if exists public.job_payments_one_paid_per_kind;
create unique index job_payments_one_paid_per_kind on public.job_payments (request_id, kind)
  where status = 'paid' and kind in ('deposit', 'final');
create unique index if not exists job_payments_one_paid_per_quote on public.job_payments (quote_id)
  where status = 'paid';

-- A quote is now a price the customer is charged, so it matters who wrote it.
-- Either side could post a message in the other's name, which would have let a
-- customer quote themselves 30p.
create or replace function public.check_chat_sender()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  job record;
begin
  if auth.uid() is null then
    return new;
  end if;
  select r.customer_id, r.status, l.business_id into job
    from public.service_requests r join public.business_listings l on l.id = r.listing_id
   where r.id = new.request_id;
  if new.sender is distinct from 'customer' and new.sender is distinct from 'business'
     or new.sender = 'customer' and job.customer_id is distinct from auth.uid()
     or new.sender = 'business' and job.business_id is distinct from auth.uid() then
    raise exception 'You can only send messages as yourself.';
  end if;
  new.created_at := now();
  if new.kind = 'quote' then
    if new.sender <> 'business' then
      raise exception 'Only the business can send a quote.';
    end if;
    if job.status not in ('pending', 'accepted') then
      raise exception 'This job is closed, so it cannot be quoted for.';
    end if;
    new.amount := round(new.amount, 2);
    if new.amount is null or new.amount < 0.30 then
      raise exception 'Card payments have to be at least £0.30, so a quote cannot be less than that.';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists chat_messages_check_sender on public.chat_messages;
create trigger chat_messages_check_sender
  before insert on public.chat_messages
  for each row execute function public.check_chat_sender();

-- What the two sides may do around the money. Named to run after
-- service_requests_field_ownership, which decides who may touch what.
create or replace function public.guard_job_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  taken record;
begin
  if auth.uid() is null or exists (select 1 from public.admins a where a.id = auth.uid()) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.paid_amount := null;
    if new.type = 'quote' then
      new.status := 'pending';
      new.scheduled_for := null;
    end if;
    return new;
  end if;

  -- Turning a quote request into an instant booking would unlock the contact
  -- details without anybody paying.
  new.type := old.type;
  new.listing_id := old.listing_id;
  new.paid_amount := old.paid_amount;

  if new.quote_accepted and not old.quote_accepted then
    raise exception 'Accepting a quote now means paying for it in the app. Close RockServ and open it again twice to get the new version, then try again.';
  end if;
  new.quoted_amount := old.quoted_amount;
  new.quote_accepted := old.quote_accepted;
  new.quote_accepted_at := old.quote_accepted_at;

  if new.deposit_amount is distinct from old.deposit_amount and new.deposit_amount is not null then
    raise exception 'Deposits are switched off. The customer now pays the full price when they accept your quote.';
  end if;

  if old.type = 'quote' and not old.quote_accepted then
    if new.scheduled_for is distinct from old.scheduled_for and new.scheduled_for is not null then
      raise exception 'This job cannot be booked in until the customer has accepted your quote and paid.';
    end if;
    if new.status = 'completed' and old.status <> 'completed' then
      raise exception 'Send a quote in the chat first. The customer pays when they accept it, and then you can finish the job.';
    end if;
  end if;

  if old.paid_amount is not null then
    if new.status = 'declined' and old.status <> 'declined' then
      raise exception 'The customer has paid. Cancel the job so they are refunded.';
    end if;
    if new.status = 'pending' then
      new.status := old.status;
    end if;
    if new.status = 'completed' then
      -- Added up from the payments themselves rather than the copy on the job.
      select coalesce(sum(p.amount), 0) as amount, coalesce(sum(p.commission), 0) as commission into taken
        from public.job_payments p where p.request_id = old.id and p.status = 'paid';
      if old.status <> 'completed' and new.job_value > taken.amount then
        raise exception 'The customer has paid £%, so the job cannot be finished for more. Send a new quote for the extra work first.', to_char(taken.amount, 'FM999999990.00');
      end if;
      if old.status = 'completed' then
        new.job_value := old.job_value;
        new.commission := old.commission;
      else
        new.job_value := taken.amount;
        new.commission := taken.commission;
      end if;
      new.commission_paid := old.commission_paid;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists service_requests_guard_payment on public.service_requests;
create trigger service_requests_guard_payment
  before insert or update on public.service_requests
  for each row execute function public.guard_job_payment();

-- Whether a customer can accept and pay for a quote right now, and what they
-- would be charged. The price comes from the quote itself. Problems come back as
-- words for the person holding the phone.
create or replace function public.quote_to_pay(p_request uuid, p_quote uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r public.service_requests;
  q public.chat_messages;
begin
  select * into r from public.service_requests where id = p_request;
  select * into q from public.chat_messages
   where id = p_quote and request_id = p_request and kind = 'quote' and sender = 'business';
  if r.id is null or q.id is null or q.amount is null then
    return jsonb_build_object('problem', 'That quote could not be found.');
  end if;
  if r.status not in ('pending', 'accepted') then
    return jsonb_build_object('problem', 'This job is closed, so there is nothing to pay.');
  end if;
  if exists (select 1 from public.job_payments p where p.quote_id = q.id and p.status = 'paid') then
    return jsonb_build_object('problem', 'You have already paid this quote.');
  end if;
  if r.quote_accepted and r.paid_amount is null then
    return jsonb_build_object('problem', 'You have already accepted a quote on this job. You pay when it is finished.');
  end if;
  if (r.quote_accepted and q.created_at <= r.quote_accepted_at) or exists (
    select 1 from public.chat_messages n
     where n.request_id = r.id and n.kind = 'quote' and n.sender = 'business' and n.created_at > q.created_at
  ) then
    return jsonb_build_object('problem', 'That quote has been replaced. Look for the newest one in the chat.');
  end if;
  return jsonb_build_object(
    'amount', round(q.amount, 2),
    'kind', case when r.quote_accepted then 'extra' else 'final' end,
    'paid', (select coalesce(sum(amount), 0) from public.job_payments where request_id = r.id and status = 'paid'),
    'commission_paid', (select coalesce(sum(commission), 0) from public.job_payments where request_id = r.id and status = 'paid')
  );
end $$;

-- Stripe says a payment has been taken. Everything that follows from it happens
-- together or not at all, so there is never a paid job that is not accepted.
--   paid       recorded, and the job is accepted if this was its quote
--   already    recorded before; Stripe sends things more than once
--   missing    nothing here matches it          } the caller gives
--   off        the job was declined or finished } the money back
--   duplicate  that has already been paid for   }
create or replace function public.settle_job_payment(p_intent text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.job_payments;
  r public.service_requests;
  outcome text := 'paid';
begin
  select * into p from public.job_payments where stripe_payment_intent_id = p_intent;
  if not found then
    return jsonb_build_object('outcome', 'missing');
  end if;
  select * into r from public.service_requests where id = p.request_id for update;
  select * into p from public.job_payments where id = p.id for update;

  if p.status in ('paid', 'refunded') then
    outcome := 'already';
  elsif r.status = 'declined' or (p.kind = 'extra' and r.status = 'completed') then
    outcome := 'off';
  elsif exists (
    select 1 from public.job_payments o
     where o.request_id = p.request_id and o.id <> p.id and o.status = 'paid'
       and (o.quote_id = p.quote_id or (o.kind = p.kind and p.kind <> 'extra'))
  ) then
    outcome := 'duplicate';
  else
    update public.job_payments set status = 'paid', paid_at = now() where id = p.id;
    if p.quote_id is not null then
      update public.service_requests s
         set quote_accepted = true,
             quote_accepted_at = now(),
             status = case when s.status = 'pending' then 'accepted' else s.status end,
             paid_amount = t.amount,
             quoted_amount = t.amount,
             commission_paid = true
        from (select sum(amount) as amount from public.job_payments where request_id = p.request_id and status = 'paid') t
       where s.id = p.request_id;
    elsif p.kind = 'final' then
      update public.service_requests set commission_paid = true where id = p.request_id;
    else
      update public.service_requests set deposit_paid_at = now() where id = p.request_id;
    end if;
  end if;
  return jsonb_build_object('outcome', outcome, 'payment_id', p.id, 'request_id', p.request_id,
    'kind', p.kind, 'amount', p.amount, 'quote', p.quote_id is not null);
end $$;

-- A payment has gone back to the customer. If that leaves nothing paid on a job
-- that is not finished, the quote is not accepted any more either.
create or replace function public.record_job_refund(p_payment uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  p public.job_payments;
  r public.service_requests;
  taken record;
begin
  select * into p from public.job_payments where id = p_payment;
  if not found then
    return;
  end if;
  select * into r from public.service_requests where id = p.request_id for update;
  update public.job_payments set status = 'refunded', refunded_at = now()
   where id = p.id and status <> 'refunded';
  if not found then
    return;
  end if;

  if p.quote_id is null then
    if p.kind = 'final' then
      -- Unless this was the second of two charges and the first one stands.
      update public.service_requests set commission_paid = false
       where id = r.id and not exists (
         select 1 from public.job_payments o where o.request_id = r.id and o.kind = 'final' and o.status = 'paid');
    elsif p.kind = 'deposit' then
      update public.service_requests set deposit_paid_at = null where id = r.id;
    end if;
    return;
  end if;

  select sum(amount) as amount, coalesce(sum(commission), 0) as commission into taken
    from public.job_payments where request_id = r.id and status = 'paid';
  if r.status = 'completed' then
    update public.service_requests set paid_amount = coalesce(taken.amount, 0), commission = taken.commission where id = r.id;
  elsif r.status <> 'declined' then
    update public.service_requests
       set paid_amount = taken.amount,
           quoted_amount = taken.amount,
           quote_accepted = taken.amount is not null,
           quote_accepted_at = case when taken.amount is not null then quote_accepted_at end,
           scheduled_for = case when taken.amount is not null then scheduled_for end,
           commission_paid = taken.amount is not null
     where id = r.id;
  end if;
end $$;

revoke all on function public.quote_to_pay(uuid, uuid) from public, anon, authenticated;
grant execute on function public.quote_to_pay(uuid, uuid) to service_role;
revoke all on function public.settle_job_payment(text) from public, anon, authenticated;
revoke all on function public.record_job_refund(uuid) from public, anon, authenticated;
grant execute on function public.settle_job_payment(text) to service_role;
grant execute on function public.record_job_refund(uuid) to service_role;
