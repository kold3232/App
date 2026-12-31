-- One slot, one customer.
create function test.book(who text, listing text, slot timestamptz) returns text language sql as $$
  select format($q$insert into public.service_requests (listing_id, customer_id, company_name, category_name, type, customer_display_name, area, job_details, scheduled_for, status)
    values (%L, %L, 'Test', 'Plumbers', 'instant', 'T.', 'Town Centre', '', %L, 'accepted')$q$, listing, test.who(who), slot) $$;

-- Off for launch (see 29), so open it first.
select test.server();
update public.app_settings set instant_booking_on = true;
select test.login('plumber');
update public.business_listings set live_booking_enabled = true, booking_days = '{1,2,3,4,5,6,7}'
  where id = 'd0000000-0000-0000-0000-000000000001';

create temp table slots as select slot_at, row_number() over (order by slot_at) n from public.available_slots('d0000000-0000-0000-0000-000000000001');

select test.login('ana');
do $$ begin execute test.book('ana', 'd0000000-0000-0000-0000-000000000001', (select slot_at from slots where n = 3)); end $$;
select test.ok('a free time can be booked', exists (select 1 from public.service_requests where type = 'instant'));

select test.login('ben');
select test.refused('nobody else can book the same time', test.book('ben', 'd0000000-0000-0000-0000-000000000001', (select slot_at from slots where n = 3)));
select test.refused('or half way into it', test.book('ben', 'd0000000-0000-0000-0000-000000000001', (select slot_at + interval '30 minutes' from slots where n = 3)));
select test.refused('or a time in the past', test.book('ben', 'd0000000-0000-0000-0000-000000000001', now() - interval '1 day'));
select test.refused('or a business that does not take instant bookings', test.book('ben', 'd0000000-0000-0000-0000-000000000002', (select slot_at from slots where n = 5)));
do $$ begin execute test.book('ben', 'd0000000-0000-0000-0000-000000000001', (select slot_at from slots where n = 4)); end $$;
select test.ok('the next slot along is still free', exists (select 1 from public.service_requests where type = 'instant'));

select test.login('plumber');
update public.service_requests set status = 'declined' where type = 'instant' and customer_id = test.who('ana');
select test.login('ben');
do $$ begin execute test.book('ben', 'd0000000-0000-0000-0000-000000000001', (select slot_at from slots where n = 3)); end $$;
select test.ok('a declined booking gives the time back', (select count(*) = 2 from public.service_requests where type = 'instant'));

insert into public.service_requests (listing_id, customer_id, company_name, category_name, type, customer_display_name, area, job_details)
  values ('d0000000-0000-0000-0000-000000000001', test.who('ben'), 'Test', 'Plumbers', 'quote', 'Ben T.', 'Town Centre', 'Drip');
select test.ok('asking for a quote is not affected', exists (select 1 from public.service_requests where job_details = 'Drip'));
