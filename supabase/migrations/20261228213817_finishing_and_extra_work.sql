-- The price the customer agreed to is the most a job can come to. Anything more
-- is a second quote, which they accept the same way and which adds to the first.

-- True when the quote was for extra work on a job already agreed.
alter table public.chat_messages add column extra boolean not null default false;
alter table public.quote_acceptances add column extra boolean not null default false;
-- The quote waiting for the customer's answer, if there is one, so both sides'
-- lists can say so. Only the database sets it.
alter table public.service_requests add column open_quote_amount numeric(10, 2);

update public.service_requests r set open_quote_amount = q.amount
from (
  select distinct on (m.request_id) m.request_id, m.amount
  from public.chat_messages m where m.kind = 'quote' and m.sender = 'business'
  order by m.request_id, m.created_at desc, m.id desc
) q
where q.request_id = r.id and r.status in ('pending', 'accepted') and not r.quote_accepted;

create or replace function public.check_chat_message()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  job public.service_requests;
  owner uuid;
begin
  select r.* into job from public.service_requests r where r.id = new.request_id;
  select l.business_id into owner from public.business_listings l where l.id = job.listing_id;
  if auth.uid() is not null and (
       (new.sender = 'business' and auth.uid() is distinct from owner)
    or (new.sender = 'customer' and auth.uid() is distinct from job.customer_id)) then
    raise exception 'You cannot send a message as somebody else.';
  end if;
  new.extra := false;
  if new.kind <> 'quote' then
    new.deposit_amount := null;
    return new;
  end if;

  if new.sender <> 'business' then
    raise exception 'Only the business can send a quote.';
  end if;
  -- Waits for anybody accepting the last quote at this very moment.
  select r.* into job from public.service_requests r where r.id = new.request_id for update;
  if job.status in ('declined', 'completed') then
    raise exception 'This job is closed, so it cannot be quoted for.';
  end if;
  if not exists (select 1 from public.business_legal_details d where d.business_id = owner) then
    raise exception 'Add your legal name and address in Settings before you quote. If you can''t see where, close RockServ and open it again, twice.';
  end if;
  new.amount := round(new.amount, 2);
  if new.amount is null or new.amount < 0.30 then
    raise exception 'A quote has to be at least £0.30, the smallest card payment.';
  end if;

  new.extra := job.quote_accepted;
  if new.extra then
    -- The customer is agreeing to pay more, so it has to say what for.
    new.text := btrim(coalesce(new.text, ''));
    if length(new.text) < 3 then
      raise exception 'Say what the extra work is. If you can''t see where, close RockServ and open it again, twice.';
    elsif length(new.text) > 200 then
      raise exception 'Keep the description of the extra work under 200 letters.';
    elsif public.looks_like_contact_details(new.text) then
      raise exception 'Phone numbers and contact handles cannot be sent in RockServ chat.';
    elsif public.looks_like_payment_evasion(new.text) then
      raise exception 'Payment details and arrangements outside RockServ cannot be sent in chat.';
    end if;
  else
    new.text := null;
  end if;

  if new.deposit_amount is not null then
    if new.extra then
      raise exception 'There is no deposit on extra work.';
    elsif new.amount < 250 then
      raise exception 'Deposits are only for quotes of £250 or more.';
    elsif new.deposit_amount < 0.30 then
      raise exception 'Card payments have to be at least £0.30, so a deposit cannot be less than that.';
    elsif new.deposit_amount > new.amount * 0.25 then
      raise exception 'A deposit can be up to 25%% of the quote, so no more than £% here.', to_char(trunc(new.amount * 0.25, 2), 'FM999999990.00');
    end if;
  end if;

  -- The customer has to agree to the new one instead.
  update public.quote_acceptances set status = 'replaced' where request_id = new.request_id and status = 'waiting';
  update public.service_requests set open_quote_amount = new.amount where id = new.request_id;
  return new;
end $$;

create or replace function public.guard_quote_on_request()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.quote_accepted and not old.quote_accepted then
    raise exception 'RockServ has been updated. Close it and open it again, twice, then accept the quote.';
  end if;
  new.quoted_amount := old.quoted_amount;
  new.quote_accepted := old.quote_accepted;
  new.quote_accepted_at := old.quote_accepted_at;
  -- One level down is the app itself. Any deeper is check_chat_message.
  if pg_trigger_depth() < 2 then
    new.open_quote_amount := old.open_quote_amount;
  end if;
  if new.deposit_amount is not null and new.deposit_amount is distinct from old.deposit_amount then
    raise exception 'The deposit is now part of the quote. Close RockServ and open it again, twice, to see how.';
  end if;
  return new;
end $$;

create or replace function public.book_quote_acceptance(p_acceptance uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  job public.service_requests;
  deal public.quote_acceptances;
begin
  -- The job first, then the agreement: the same order a new quote takes them.
  select r.* into job from public.service_requests r
    where r.id = (select a.request_id from public.quote_acceptances a where a.id = p_acceptance) for update;
  select a.* into deal from public.quote_acceptances a where a.id = p_acceptance for update;
  if deal.id is null then
    return 'void';
  elsif deal.status = 'booked' then
    return 'already';
  elsif deal.status <> 'waiting' or job.quote_accepted <> deal.extra or job.status not in ('pending', 'accepted') then
    return 'void';
  end if;
  if deal.extra then
    update public.service_requests set quoted_amount = quoted_amount + deal.amount, open_quote_amount = null where id = job.id;
  else
    update public.service_requests set
      -- The business offered and the customer agreed, so there is nothing left
      -- for the business to accept.
      status = 'accepted',
      quoted_amount = deal.amount,
      quote_accepted = true,
      quote_accepted_at = deal.accepted_at,
      open_quote_amount = null,
      deposit_amount = deal.deposit_amount,
      deposit_requested_at = case when deal.deposit_amount is not null then deal.accepted_at end,
      deposit_paid_at = case when deal.deposit_amount is not null then now() end
    where id = job.id;
  end if;
  update public.quote_acceptances set status = 'booked', booked_at = now() where id = deal.id;
  return 'booked';
end $$;

create or replace function public.record_quote_acceptance(p_quote uuid, p_customer uuid, p_wording text, p_boxes text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  job public.service_requests;
  quote public.chat_messages;
  deal uuid;
begin
  select m.* into quote from public.chat_messages m where m.id = p_quote and m.kind = 'quote' and m.sender = 'business';
  select r.* into job from public.service_requests r where r.id = quote.request_id for update;
  if job.id is null or job.customer_id is distinct from p_customer then
    return jsonb_build_object('error', 'This is not your quote.');
  elsif job.status not in ('pending', 'accepted') then
    return jsonb_build_object('error', 'This job is closed.');
  elsif job.quote_accepted <> quote.extra or exists (select 1 from public.quote_acceptances a where a.quote_id = quote.id and a.status = 'booked') then
    return jsonb_build_object('error', 'You have already accepted this quote.');
  elsif quote.id is distinct from (select m.id from public.chat_messages m
      where m.request_id = job.id and m.kind = 'quote' and m.sender = 'business' order by m.created_at desc, m.id desc limit 1) then
    return jsonb_build_object('error', 'There is a newer quote. Please look at that one instead.');
  end if;
  insert into public.quote_acceptances (request_id, quote_id, customer_id, amount, deposit_amount, wording, boxes_ticked, extra)
    values (job.id, quote.id, p_customer, quote.amount, quote.deposit_amount, p_wording, p_boxes, quote.extra)
    on conflict (quote_id) do update set wording = excluded.wording, boxes_ticked = excluded.boxes_ticked, accepted_at = now(), status = 'waiting'
    returning id into deal;
  if quote.deposit_amount is null then
    perform public.book_quote_acceptance(deal);
  end if;
  return jsonb_build_object('id', deal, 'booked', quote.deposit_amount is null);
end $$;

-- What a finished job may come to. Named to run after
-- service_requests_field_ownership, which stops customers finishing jobs.
create or replace function public.guard_finished_price()
returns trigger language plpgsql set search_path = public as $$
declare
  deposit numeric;
begin
  if new.status <> 'completed' or (old.status = 'completed' and new.job_value is not distinct from old.job_value) then
    return new;
  end if;
  if not new.quote_accepted or new.quoted_amount is null then
    raise exception 'The customer has to accept a quote before you can finish the job. Send them one in the chat.';
  end if;
  new.job_value := round(new.job_value, 2);
  if new.job_value is null or new.job_value < 0.30 then
    raise exception 'Enter what the job came to, at least £0.30.';
  elsif new.job_value > new.quoted_amount then
    raise exception 'The customer agreed to £%. For anything more, send a quote for the extra work first.', to_char(new.quoted_amount, 'FM999999990.00');
  elsif exists (select 1 from public.job_payments p where p.request_id = new.id and p.kind = 'final' and p.status = 'paid') then
    raise exception 'The customer has already paid for this job, so the price cannot change.';
  end if;
  select coalesce(sum(p.amount), 0) into deposit from public.job_payments p
    where p.request_id = new.id and p.kind = 'deposit' and p.status = 'paid';
  if new.job_value < deposit then
    raise exception 'The customer has already paid a £% deposit, so the job cannot come to less. Email support@rockserv.gi if it should.', to_char(deposit, 'FM999999990.00');
  elsif new.job_value > deposit and new.job_value - deposit < 0.30 then
    raise exception 'That leaves less than £0.30 to pay, which is too small for a card.';
  end if;
  return new;
end $$;
create trigger service_requests_guard_price before update on public.service_requests
  for each row execute function public.guard_finished_price();
