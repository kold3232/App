-- Instant booking stays off until RockServ opens it.
select test.login('plumber');
update public.business_listings set live_booking_enabled = true, tagline = 'Saved' where id = 'd0000000-0000-0000-0000-000000000001';
select test.ok('a business cannot switch it on, and the rest of its changes still save',
  (select not live_booking_enabled and tagline = 'Saved' from public.business_listings where id = 'd0000000-0000-0000-0000-000000000001'));
insert into public.business_listings (business_id, name, live_booking_enabled) values (test.who('plumber'), 'Second listing', true);
select test.ok('or start a listing with it on', (select not live_booking_enabled from public.business_listings where name = 'Second listing'));
update public.app_settings set instant_booking_on = true;
select test.ok('or open it for everybody', (select not instant_booking_on from public.app_settings));

select test.login('ana');
select test.ok('customers are offered no times', not exists (select 1 from public.available_slots('d0000000-0000-0000-0000-000000000001')));
select test.refused('and cannot book one', $$insert into public.service_requests (listing_id, customer_id, company_name, category_name, type, customer_display_name, area, job_details, scheduled_for, status)
  values ('d0000000-0000-0000-0000-000000000001', test.who('ana'), 'T', 'P', 'instant', 'A', 'TC', '', now() + interval '2 days', 'accepted')$$);
insert into public.service_requests (listing_id, customer_id, company_name, category_name, type, customer_display_name, area, job_details)
  values ('d0000000-0000-0000-0000-000000000001', test.who('ana'), 'T', 'Plumbers', 'quote', 'Ana T.', 'TC', 'Quote 29');
select test.ok('asking for a quote still works', exists (select 1 from public.service_requests where job_details = 'Quote 29'));

select test.login('admin');
update public.app_settings set instant_booking_on = true;
select test.login('plumber');
update public.business_listings set live_booking_enabled = true where id = 'd0000000-0000-0000-0000-000000000001';
select test.ok('once RockServ opens it, a business can choose it', (select live_booking_enabled from public.business_listings where id = 'd0000000-0000-0000-0000-000000000001'));
