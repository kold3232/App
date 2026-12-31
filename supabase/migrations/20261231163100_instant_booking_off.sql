-- Instant booking is off for launch. It takes a time with no agreed price, so
-- customers ask for a quote instead.
--
-- One switch for the whole of RockServ. To open it later, with no app update:
--   update public.app_settings set instant_booking_on = true;
-- Each business then chooses for itself, as before.
alter table public.app_settings add column instant_booking_on boolean not null default false;

-- While it is off, no listing can have it on. The value is held at off rather
-- than refused, because the app already on phones sends it with every save and
-- a refusal would stop a business saving anything else.
create function public.hold_instant_booking_off()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.live_booking_enabled and not exists (select 1 from public.app_settings where id = 1 and instant_booking_on) then
    new.live_booking_enabled := false;
  end if;
  return new;
end $$;
create trigger business_listings_hold_instant_booking_off
  before insert or update on public.business_listings
  for each row execute function public.hold_instant_booking_off();

-- This is what takes "Book a time" off the app already on phones.
update public.business_listings set live_booking_enabled = false where live_booking_enabled;

-- As before, plus the first check, for a phone that still has the page open.
create or replace function public.check_instant_booking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.type is distinct from 'instant' then
    return new;
  end if;
  if not exists (select 1 from public.app_settings where id = 1 and instant_booking_on) then
    raise exception 'Booking a time is not open yet. Please request a quote instead.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(
    'book:' || (select l.business_id from public.business_listings l where l.id = new.listing_id)::text, 0));
  if new.scheduled_for is null
     or not exists (select 1 from public.available_slots(new.listing_id) s where s.slot_at = new.scheduled_for) then
    raise exception 'That time is no longer available.';
  end if;
  return new;
end $$;
