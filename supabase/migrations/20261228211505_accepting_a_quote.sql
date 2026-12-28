-- Accepting a quote becomes something only the server can do, after the customer
-- has seen the price, who they are hiring and the cancellation rules. What they
-- saw is kept word for word.

-- Who a customer is really hiring. Shown on the accept screen only, so it has
-- its own table: anybody can read the businesses table.
create table public.business_legal_details (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  legal_name text not null check (length(btrim(legal_name)) between 2 and 150),
  address text not null check (length(btrim(address)) between 5 and 300),
  phone text not null check (length(btrim(phone)) between 5 and 40),
  email text not null check (email like '%_@_%' and length(email) <= 200),
  updated_at timestamptz not null default now()
);
alter table public.business_legal_details enable row level security;
create policy "A business reads its own details" on public.business_legal_details for select using (auth.uid() = business_id);
create policy "A business adds its own details" on public.business_legal_details for insert with check (auth.uid() = business_id);
create policy "A business changes its own details" on public.business_legal_details for update using (auth.uid() = business_id) with check (auth.uid() = business_id);
create policy "Admins read every business's details" on public.business_legal_details for select using (exists (select 1 from public.admins a where a.id = auth.uid()));

-- The deposit is part of the quote now, not something asked for afterwards.
alter table public.chat_messages add column deposit_amount numeric(10, 2);

-- One row per quote a customer agreed to. 'waiting' means a deposit is still to
-- be paid, so nothing is booked. Only the server writes here.
create table public.quote_acceptances (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.service_requests (id) on delete cascade,
  quote_id uuid not null unique references public.chat_messages (id) on delete cascade,
  customer_id uuid references public.customers (id) on delete set null,
  amount numeric(10, 2) not null check (amount > 0),
  deposit_amount numeric(10, 2) check (deposit_amount > 0),
  wording text not null,
  boxes_ticked text[] not null,
  status text not null default 'waiting' check (status in ('waiting', 'booked', 'replaced')),
  accepted_at timestamptz not null default now(),
  booked_at timestamptz,
  emailed_at timestamptz
);
create index quote_acceptances_request_idx on public.quote_acceptances (request_id);
alter table public.quote_acceptances enable row level security;
create policy "The customer reads what they agreed to" on public.quote_acceptances for select using (auth.uid() = customer_id);
create policy "The business reads what was agreed" on public.quote_acceptances for select using (exists (
  select 1 from public.service_requests r join public.business_listings l on l.id = r.listing_id
  where r.id = quote_acceptances.request_id and l.business_id = auth.uid()));
create policy "Admins read every agreement" on public.quote_acceptances for select using (exists (select 1 from public.admins a where a.id = auth.uid()));

-- Which agreement a deposit was paid for.
alter table public.job_payments add column acceptance_id uuid references public.quote_acceptances (id) on delete set null;

-- Every message has to be from whoever is sending it, and a quote has to be one
-- the customer could go on to accept.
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

  if new.deposit_amount is not null then
    if job.quote_accepted then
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
  return new;
end $$;
create trigger chat_messages_check before insert on public.chat_messages
  for each row execute function public.check_chat_message();
revoke execute on function public.check_chat_message() from public, anon, authenticated;

-- Nobody accepts a quote or changes the price from the app itself any more.
-- Named to run after service_requests_field_ownership.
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
  if new.deposit_amount is not null and new.deposit_amount is distinct from old.deposit_amount then
    raise exception 'The deposit is now part of the quote. Close RockServ and open it again, twice, to see how.';
  end if;
  return new;
end $$;
create trigger service_requests_guard_quote before update on public.service_requests
  for each row execute function public.guard_quote_on_request();

-- Puts an agreement into effect: straight away when there is no deposit, or once
-- Stripe says the deposit is paid. 'void' means a newer quote took its place or
-- the job is off, so any deposit has to go back.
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
  elsif deal.status <> 'waiting' or job.quote_accepted or job.status not in ('pending', 'accepted') then
    return 'void';
  end if;
  update public.service_requests set
    quoted_amount = deal.amount,
    quote_accepted = true,
    quote_accepted_at = deal.accepted_at,
    deposit_amount = deal.deposit_amount,
    deposit_requested_at = case when deal.deposit_amount is not null then deal.accepted_at end,
    deposit_paid_at = case when deal.deposit_amount is not null then now() end
  where id = job.id;
  update public.quote_acceptances set status = 'booked', booked_at = now() where id = deal.id;
  return 'booked';
end $$;
revoke execute on function public.book_quote_acceptance(uuid) from public, anon, authenticated;
grant execute on function public.book_quote_acceptance(uuid) to service_role;

-- Records that the customer agreed, and books the job if there is no deposit.
-- Answers with either the agreement or the reason it could not be made.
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
  elsif job.quote_accepted then
    return jsonb_build_object('error', 'You have already accepted a quote for this job.');
  elsif job.status not in ('pending', 'accepted') then
    return jsonb_build_object('error', 'This job is closed.');
  elsif quote.id is distinct from (select m.id from public.chat_messages m
      where m.request_id = job.id and m.kind = 'quote' and m.sender = 'business' order by m.created_at desc, m.id desc limit 1) then
    return jsonb_build_object('error', 'There is a newer quote. Please look at that one instead.');
  end if;
  insert into public.quote_acceptances (request_id, quote_id, customer_id, amount, deposit_amount, wording, boxes_ticked)
    values (job.id, quote.id, p_customer, quote.amount, quote.deposit_amount, p_wording, p_boxes)
    on conflict (quote_id) do update set wording = excluded.wording, boxes_ticked = excluded.boxes_ticked, accepted_at = now(), status = 'waiting'
    returning id into deal;
  if quote.deposit_amount is null then
    perform public.book_quote_acceptance(deal);
  end if;
  return jsonb_build_object('id', deal, 'booked', quote.deposit_amount is null);
end $$;
revoke execute on function public.record_quote_acceptance(uuid, uuid, text, text[]) from public, anon, authenticated;
grant execute on function public.record_quote_acceptance(uuid, uuid, text, text[]) to service_role;
