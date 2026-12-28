-- When a customer cancels after work has started, support agrees a fair share
-- with the business. It has 7 days to say how much, or everything goes back.
alter table public.service_requests
  add column share_asked_at timestamptz,
  add column share_settled_at timestamptz;

create or replace function public.guard_fair_share()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then
    new.share_asked_at := old.share_asked_at;
    new.share_settled_at := old.share_settled_at;
  end if;
  return new;
end $$;
create trigger service_requests_guard_fair_share before update on public.service_requests
  for each row execute function public.guard_fair_share();

-- As before, except that the server is trusted: settling a job can bring it
-- below the deposit, once the difference has been refunded.
create or replace function public.guard_finished_price()
returns trigger language plpgsql set search_path = public as $$
declare
  deposit numeric;
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.status <> 'completed' or (old.status = 'completed' and new.job_value is not distinct from old.job_value) then
    return new;
  end if;
  if old.share_asked_at is not null then
    raise exception 'The customer has asked to cancel this job. Email support@rockserv.gi with what is fair for the work you have done.';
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
