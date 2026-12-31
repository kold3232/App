-- Report and block in chat, for customers and businesses.
--
-- A block is between two accounts, not one job: neither can message the other
-- in any chat, and the customer cannot send that business a new request. A job
-- already booked is left alone. Reports and blocks both go on the team's To do
-- page as an admin alert, which admins on an older app see too.
create table public.chat_blocks (
  customer_id uuid not null references public.customers (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  blocked_by text not null check (blocked_by in ('customer', 'business')),
  created_at timestamptz not null default now(),
  primary key (customer_id, business_id, blocked_by)
);
-- Nobody reads or writes this directly. The functions below do.
alter table public.chat_blocks enable row level security;
create policy "Admins read blocks" on public.chat_blocks for select using (exists (select 1 from public.admins a where a.id = auth.uid()));

-- The two sides of a chat, and which one is asking. No row for anybody else.
create or replace function public.my_side_of_chat(p_request_id uuid)
returns table (customer_id uuid, business_id uuid, side text, case_number bigint, who text, other text)
language sql stable security definer set search_path = public as $$
  select r.customer_id, l.business_id, s.side, r.case_number,
         case s.side when 'customer' then c.label else r.company_name end,
         case s.side when 'customer' then r.company_name else c.label end
  from public.service_requests r
  join public.business_listings l on l.id = r.listing_id
  cross join lateral (select coalesce(nullif(r.customer_display_name, ''), 'Customer') as label) c
  cross join lateral (select case when r.customer_id = auth.uid() then 'customer' else 'business' end as side) s
  where r.id = p_request_id and auth.uid() in (r.customer_id, l.business_id)
$$;
revoke execute on function public.my_side_of_chat(uuid) from public, anon, authenticated;

-- 'me' if I blocked them, 'them' if they blocked me, otherwise nothing.
create or replace function public.chat_block(p_request_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select case when b.blocked_by = m.side then 'me' else 'them' end
  from public.my_side_of_chat(p_request_id) m
  join public.chat_blocks b on b.customer_id = m.customer_id and b.business_id = m.business_id
  order by b.blocked_by = m.side desc limit 1
$$;
revoke execute on function public.chat_block(uuid) from public, anon;
grant execute on function public.chat_block(uuid) to authenticated;

create or replace function public.block_chat(p_request_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  me record;
  booked text;
begin
  select * into me from public.my_side_of_chat(p_request_id);
  if not found then
    raise exception 'This is not your chat.';
  elsif me.customer_id is null then
    raise exception 'This person has deleted their account, so they cannot contact you.';
  end if;
  insert into public.chat_blocks (customer_id, business_id, blocked_by)
    values (me.customer_id, me.business_id, me.side) on conflict do nothing;
  if not found then
    return;
  end if;

  -- An agreement still waiting for its deposit is not a booking. If the deposit
  -- is being paid at this moment, it goes back.
  update public.quote_acceptances a set status = 'replaced'
    from public.service_requests r join public.business_listings l on l.id = r.listing_id
    where a.request_id = r.id and a.status = 'waiting' and r.customer_id = me.customer_id and l.business_id = me.business_id;

  select string_agg('#' || r.case_number, ', ' order by r.case_number) into booked
    from public.service_requests r join public.business_listings l on l.id = r.listing_id
    where r.customer_id = me.customer_id and l.business_id = me.business_id
      and (r.status = 'accepted' or (r.status = 'pending' and r.quote_accepted));
  -- Blocking, unblocking and blocking again is still one thing to look at.
  if not exists (select 1 from public.admin_alerts a where a.request_id = p_request_id and a.resolved_at is null
                 and a.key like 'chat-block:' || me.side || ':%') then
    insert into public.admin_alerts (key, title, body, request_id) values (
      'chat-block:' || me.side || ':' || gen_random_uuid(),
      case me.side when 'customer' then 'Customer blocked a business' else 'Business blocked a customer' end,
      format('Case #%s: %s blocked %s. %s', me.case_number, me.who, me.other,
        coalesce('Still booked between them: case ' || booked || '.', 'No jobs are booked between them.')),
      p_request_id);
  end if;
end $$;
revoke execute on function public.block_chat(uuid) from public, anon;
grant execute on function public.block_chat(uuid) to authenticated;

-- destructive-ok: this only takes off a block the same person put on.
create or replace function public.unblock_chat(p_request_id uuid)
returns void language sql security definer set search_path = public as $$
  delete from public.chat_blocks b using public.my_side_of_chat(p_request_id) m
    where b.customer_id = m.customer_id and b.business_id = m.business_id and b.blocked_by = m.side
$$;
revoke execute on function public.unblock_chat(uuid) from public, anon;
grant execute on function public.unblock_chat(uuid) to authenticated;

create or replace function public.report_chat(p_request_id uuid, p_reason text, p_details text)
returns void language plpgsql security definer set search_path = public as $$
declare
  me record;
begin
  select * into me from public.my_side_of_chat(p_request_id);
  if not found then
    raise exception 'This is not your chat.';
  elsif coalesce(trim(p_reason), '') = '' then
    raise exception 'Pick what is wrong.';
  end if;
  -- One at a time from each side. Taking the job's row stops a double tap.
  perform 1 from public.service_requests r where r.id = p_request_id for update;
  if exists (select 1 from public.admin_alerts a where a.request_id = p_request_id and a.resolved_at is null
             and a.key like 'chat-report:' || me.side || ':%') then
    raise exception 'You have already reported this chat, and RockServ is looking into it.';
  end if;
  insert into public.admin_alerts (key, title, body, request_id) values (
    'chat-report:' || me.side || ':' || gen_random_uuid(),
    'Chat reported: ' || left(trim(p_reason), 60),
    format('Case #%s: %s (%s) reported %s.', me.case_number, me.who, me.side, me.other)
      || coalesce(E'\n' || nullif(left(trim(p_details), 1000), ''), ''),
    p_request_id);
end $$;
revoke execute on function public.report_chat(uuid, text, text) from public, anon;
grant execute on function public.report_chat(uuid, text, text) to authenticated;

-- What refuses a blocked person, whichever version of the app they have.
-- Named to run after chat_messages_check, which makes sure the sender is one of
-- the two.
create or replace function public.guard_blocked_message()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  case public.chat_block(new.request_id)
    when 'me' then raise exception 'You have blocked them. Unblock them first if you want to send a message.';
    when 'them' then raise exception 'Messages are turned off in this chat. If you need help with a job, email support@rockserv.gi.';
    else return new;
  end case;
end $$;
revoke execute on function public.guard_blocked_message() from public, anon, authenticated;
create trigger chat_messages_guard_blocked before insert on public.chat_messages
  for each row execute function public.guard_blocked_message();

create or replace function public.guard_blocked_request()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  found_by text;
begin
  if auth.uid() is null or new.customer_id is distinct from auth.uid() then
    return new;
  end if;
  select b.blocked_by into found_by
    from public.chat_blocks b join public.business_listings l on l.business_id = b.business_id
    where l.id = new.listing_id and b.customer_id = new.customer_id
    order by b.blocked_by = 'customer' desc limit 1;
  if found_by = 'customer' then
    raise exception 'You have blocked this business. Open your chat with them and unblock them first.';
  elsif found_by = 'business' then
    raise exception 'This business cannot take your request. Please try another one.';
  end if;
  return new;
end $$;
revoke execute on function public.guard_blocked_request() from public, anon, authenticated;
create trigger service_requests_guard_blocked before insert on public.service_requests
  for each row execute function public.guard_blocked_request();
