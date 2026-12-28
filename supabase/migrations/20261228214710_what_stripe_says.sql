-- Keeps what Stripe tells us about a payment after it was taken: how much has
-- gone back, when the business can expect the money, and whether the customer's
-- bank has disputed it.
alter table public.job_payments
  add column refunded_amount numeric(10, 2) not null default 0,
  add column available_on timestamptz,
  add column dispute_status text check (dispute_status in ('open', 'won', 'lost')),
  add column disputed_at timestamptz;
update public.job_payments set refunded_amount = amount where status = 'refunded';
alter table public.job_payments
  add constraint job_payments_refunded_amount_check check (refunded_amount >= 0 and refunded_amount <= amount);

-- 'refunded' means all of it. Kept true here so that no server function has to
-- remember to fill in both.
create or replace function public.fill_refunded_amount()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'refunded' then
    new.refunded_amount := new.amount;
  end if;
  return new;
end $$;
create trigger job_payments_fill_refunded before insert or update on public.job_payments
  for each row execute function public.fill_refunded_amount();

-- Money problems a person has to deal with. The key stops Stripe repeating
-- itself from raising the same one twice.
create table public.admin_alerts (
  key text primary key,
  title text not null,
  body text not null,
  request_id uuid references public.service_requests (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
alter table public.admin_alerts enable row level security;
create policy "Admins read alerts" on public.admin_alerts for select using (exists (select 1 from public.admins a where a.id = auth.uid()));
create policy "Admins close alerts" on public.admin_alerts for update using (exists (select 1 from public.admins a where a.id = auth.uid()))
  with check (exists (select 1 from public.admins a where a.id = auth.uid()));
