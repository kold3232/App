-- How much one account can send, so nobody can flood businesses, or use up the
-- day's emails, with a made-up account. Set well above what real people do.
--
-- Counting only works if the time can be trusted, and the app was free to send
-- its own. It is now the moment the row arrives. (The day a job was asked
-- for also decides whether it falls in a business's free month.)
create function public.limit_requests()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  theirs uuid;
begin
  if me is null or new.customer_id is distinct from me then
    return new;
  end if;
  new.created_at := now();
  -- One at a time for each person, or a burst sent together would all be let in.
  perform pg_advisory_xact_lock(hashtextextended('requests:' || me::text, 0));
  if (select count(*) from public.service_requests r where r.customer_id = me and r.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'You have sent 20 requests in the last 24 hours, which is the most we allow. Please try again later, or email support@rockserv.gi.';
  end if;
  select l.business_id into theirs from public.business_listings l where l.id = new.listing_id;
  if (select count(*) from public.service_requests r join public.business_listings l on l.id = r.listing_id
      where r.customer_id = me and l.business_id = theirs and r.created_at > now() - interval '24 hours'
        and r.status = 'pending' and r.first_business_reply_at is null) >= 5 then
    raise exception 'This business has not answered your last 5 requests yet. Please give it time to reply.';
  end if;
  return new;
end $$;
revoke execute on function public.limit_requests() from public, anon, authenticated;
-- Named to run last, so a request that is refused for another reason says so.
create trigger service_requests_z_limit before insert on public.service_requests
  for each row execute function public.limit_requests();

create function public.limit_messages()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    return new;
  end if;
  if new.created_at not between now() - interval '5 minutes' and now() + interval '5 minutes' then
    new.created_at := now();
  end if;
  perform pg_advisory_xact_lock(hashtextextended('messages:' || me::text, 0));
  if (select count(*) from public.service_requests r
        join public.business_listings l on l.id = r.listing_id
        join public.chat_messages m on m.request_id = r.id and m.created_at > now() - interval '10 minutes'
      where (r.customer_id = me and m.sender = 'customer') or (l.business_id = me and m.sender = 'business')) >= 60 then
    raise exception 'You are sending messages very quickly. Please wait a few minutes and try again.';
  end if;
  return new;
end $$;
revoke execute on function public.limit_messages() from public, anon, authenticated;
create trigger chat_messages_z_limit before insert on public.chat_messages
  for each row execute function public.limit_messages();
