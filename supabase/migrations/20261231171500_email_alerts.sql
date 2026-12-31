-- Email alerts for people with no phone to notify: one per chat until they open it,
-- plus one for every quote, because a quote nobody sees is a job lost.
--
-- One row for each person and job, saying when they were last emailed about it
-- and which quote they have been told of.
-- Only the server reads or writes this.
create table public.email_alerts (
  request_id uuid not null references public.service_requests (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  sent_at timestamptz not null default now(),
  quote_at timestamptz,
  primary key (request_id, user_id)
);
alter table public.email_alerts enable row level security;
revoke all on public.email_alerts from public, anon, authenticated;
grant all on public.email_alerts to service_role;

-- Whether to email this person about this job now. Saying yes also writes it
-- down, in one step, so two things happening together still make one email.
--
-- p_about: 'message' or 'quote', so not if they have read it. Anything else: not
--          if they have opened the chat since p_since.
-- A quote they have not been emailed about goes even if the last email is unopened.
create function public.claim_email_alert(p_request_id uuid, p_user_id uuid, p_about text, p_since timestamptz)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  opened timestamptz;
  waiting timestamptz := p_since;
  quote timestamptz;
begin
  select c.last_read_at into opened from public.chat_reads c
    where c.request_id = p_request_id and c.user_id = p_user_id;
  if p_about in ('message', 'quote') then
    select max(m.created_at) into waiting
      from public.chat_messages m join public.service_requests r on r.id = m.request_id
      where m.request_id = p_request_id
        and (p_about = 'message' or m.kind = 'quote')
        and m.sender <> case when r.customer_id = p_user_id then 'customer' else 'business' end;
  end if;
  if waiting is null or opened >= waiting then
    return false;
  end if;
  if p_about = 'quote' then
    quote := waiting;
  end if;

  insert into public.email_alerts as a (request_id, user_id, quote_at) values (p_request_id, p_user_id, quote)
  on conflict (request_id, user_id) do update set sent_at = now(), quote_at = coalesce(quote, a.quote_at)
    where opened > a.sent_at or quote > coalesce(a.quote_at, '-infinity');
  return found;
end $$;
revoke execute on function public.claim_email_alert(uuid, uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_email_alert(uuid, uuid, text, timestamptz) to service_role;
