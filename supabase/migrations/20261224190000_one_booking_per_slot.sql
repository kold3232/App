-- Two people could book the same time. The app only offers free slots, but if
-- two customers had the same list open, both bookings went through.
--
-- Now a booking has to be for a time that is free at the moment it is saved.
-- Bookings for one listing are taken one at a time, so whoever is second is
-- checked after the first has landed. The app already tells them the slot has
-- gone and shows the times that are left.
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
  perform pg_advisory_xact_lock(hashtextextended('book:' || new.listing_id::text, 0));
  if new.scheduled_for is null
     or not exists (select 1 from public.available_slots(new.listing_id) s where s.slot_at = new.scheduled_for) then
    raise exception 'That time is no longer available.';
  end if;
  return new;
end $$;

drop trigger if exists service_requests_check_instant_booking on public.service_requests;
create trigger service_requests_check_instant_booking
  before insert on public.service_requests
  for each row execute function public.check_instant_booking();
