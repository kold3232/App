-- Lets a business cancel a job it has already accepted.
--
-- A cancelled job is saved as 'declined' with the time it was cancelled. It is
-- not a new status, because the app already on people's phones would crash on
-- one it has never heard of. To that version it simply looks declined, and
-- everything that ignores declined jobs (free slots, the diary, earnings)
-- already does the right thing.
alter table public.service_requests add column if not exists cancelled_at timestamptz;

-- Same rules as before, with one line added at the top: the server is not a
-- customer, so its own changes are kept. Until now they were quietly put back,
-- which would have stopped it cancelling a job, and meant the webhook's note
-- that a job's commission was paid never stuck.
create or replace function public.enforce_service_request_field_ownership()
returns trigger language plpgsql as $$
declare
  is_customer boolean;
  is_business boolean;
  is_employee boolean;
  wants_done boolean;
begin
  if auth.uid() is null then
    return new;
  end if;

  if exists (select 1 from public.admins a where a.id = auth.uid()) then
    return new;
  end if;

  is_customer := (auth.uid() = old.customer_id);
  is_business := exists (
    select 1 from public.business_listings l
    where l.id = old.listing_id and l.business_id = auth.uid()
  );
  is_employee := exists (
    select 1 from public.business_employees e
    where e.id = old.assigned_employee_id and e.user_id = auth.uid() and e.status = 'active'
  );

  -- An employee may move exactly one flag on their own job and nothing else.
  if is_employee and not is_business and not is_customer then
    wants_done := new.employee_done;
    new := old;
    new.employee_done := wants_done;
    new.employee_done_at := case
      when wants_done and not old.employee_done then now()
      when not wants_done then null
      else old.employee_done_at
    end;
    return new;
  end if;

  -- Accepting a quote is what unlocks the contact details, so this is the
  -- line that matters most. The area and display name are the customer's to
  -- set too — a business must not be able to rewrite what it was shown.
  if not is_customer then
    new.customer_id := old.customer_id;
    new.quoted_amount := old.quoted_amount;
    new.quote_accepted := old.quote_accepted;
    new.quote_accepted_at := old.quote_accepted_at;
    new.customer_display_name := old.customer_display_name;
    new.area := old.area;
    new.is_business_customer := old.is_business_customer;
    -- A business may clear a confirmation when it re-completes a job, but
    -- must never be able to confirm on the customer's behalf.
    if new.customer_confirmed and not old.customer_confirmed then
      new.customer_confirmed := old.customer_confirmed;
    end if;
  end if;

  -- The other direction: job value drives commission, so a customer must not
  -- be able to zero it, mark it paid, or close the job off themselves. Nor
  -- can they hand their own job to someone else's employee, or move it in the
  -- business's diary, or waive the deposit they were asked for.
  if not is_business then
    new.status := old.status;
    new.job_value := old.job_value;
    new.commission := old.commission;
    new.commission_paid := old.commission_paid;
    new.scheduled_slot := old.scheduled_slot;
    new.scheduled_for := old.scheduled_for;
    new.assigned_employee_id := old.assigned_employee_id;
    new.assignment_notes := old.assignment_notes;
    new.assignment_map_url := old.assignment_map_url;
    new.assigned_at := old.assigned_at;
    new.employee_done := old.employee_done;
    new.employee_done_at := old.employee_done_at;
    new.deposit_amount := old.deposit_amount;
    new.deposit_requested_at := old.deposit_requested_at;
  end if;

  -- Raising the deposit after it has been paid would mean asking for money
  -- against a figure the customer never agreed to, so it is frozen once a
  -- deposit payment has succeeded.
  if new.deposit_amount is distinct from old.deposit_amount
     and exists (
       select 1 from public.job_payments p
       where p.request_id = old.id and p.kind = 'deposit' and p.status = 'paid'
     ) then
    raise exception 'The deposit has already been paid and cannot be changed.'
      using errcode = 'check_violation';
  end if;

  return new;
end $$;

-- Cancelling goes through the cancel-job function, which gives any deposit
-- back first. Nobody can mark a job cancelled from the app, bring a cancelled
-- one back, or decline a job while still holding its deposit. Named to run
-- after service_requests_field_ownership.
create or replace function public.guard_cancelled_job()
returns trigger language plpgsql as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.cancelled_at := null;
    return new;
  end if;

  new.cancelled_at := old.cancelled_at;
  if old.cancelled_at is not null then
    new.status := old.status;
  elsif new.status = 'declined' and old.status <> 'declined' and old.deposit_paid_at is not null then
    raise exception 'The customer has paid a deposit. Cancel the job so it is refunded.'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists service_requests_guard_cancelled on public.service_requests;
create trigger service_requests_guard_cancelled
  before insert or update on public.service_requests
  for each row execute function public.guard_cancelled_job();
