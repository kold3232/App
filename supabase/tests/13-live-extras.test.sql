-- The pieces that were on live before they were in the repository, and where
-- they meet everything else.
select test.server();
update public.service_requests set status = 'accepted', quote_accepted = true, quoted_amount = 100 where id = 'e0000000-0000-0000-0000-000000000003';
select test.login('plumber');
update public.service_requests set status = 'completed', job_value = 100, commission = 10 where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('no commission is recorded at launch', (select commission = 0 and completed_at is not null from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));
select test.ok('a business can see its own account', public.commission_summary() is not null and public.commission_plan() is not null);
select test.refused('but not another business''s', $$select public.commission_summary(test.who('painter'))$$);
update public.businesses set commission_rate = 0, commission_free_until = now() + interval '9 years' where id = test.who('plumber');
select test.ok('or set its own rate', (select commission_rate is null and commission_free_until is null from public.businesses where id = test.who('plumber')));
update public.app_settings set commission_rate_low = 0;
select test.ok('or anybody else''s', (select commission_rate_low = 0.10 from public.app_settings));

select set_config('request.jwt.claim.sub', '', true), set_config('role', 'anon', true);
select test.refused('nobody can look up a business without signing in', $$select public.commission_summary('b0000000-0000-0000-0000-000000000001')$$);
select test.refused('or its rates', $$select public.commission_plan('b0000000-0000-0000-0000-000000000001')$$);

-- Once the app has launched and the free month is over, the plans take over.
select test.login('admin');
update public.app_settings set launch_date = '2020-01-01';
select test.server();
update public.businesses set approved_at = '2020-01-01';
select test.ok('after the free month it uses the rates: 10% to £1,000, then 5%', public.commission_for('d0000000-0000-0000-0000-000000000001', 2000) = 150);

-- Chat read markers and reports
select test.login('ana');
insert into public.chat_messages (request_id, sender, kind, text) values ('e0000000-0000-0000-0000-000000000003', 'customer', 'text', 'Hello');
select test.login('plumber');
select test.ok('an unread message is counted', (select unread_count = 1 from public.my_chat_threads() where request_id = 'e0000000-0000-0000-0000-000000000003'));
select public.mark_chat_read('e0000000-0000-0000-0000-000000000003');
select test.ok('until it is read', (select unread_count = 0 from public.my_chat_threads() where request_id = 'e0000000-0000-0000-0000-000000000003'));
select test.login('ben');
select test.ok('nobody else sees the chat', not exists (select 1 from public.my_chat_threads()));
select test.refused('or reports a job that is not theirs', $$insert into public.job_reports (request_id, customer_id, kind) values ('e0000000-0000-0000-0000-000000000003', test.who('ben'), 'no_show')$$);

select test.server();
insert into public.service_requests (id, listing_id, customer_id, company_name, category_name, type, customer_display_name, area, job_details, status)
  values ('f0000000-0000-0000-0000-000000000013', 'd0000000-0000-0000-0000-000000000001', test.who('ben'), 'Test Plumbing', 'Plumbers', 'quote', 'Ben T.', 'TC', 'x', 'declined');
select test.login('ben');
insert into public.job_reports (request_id, customer_id, kind, reason, status) values ('f0000000-0000-0000-0000-000000000013', test.who('ben'), 'no_show', 'Never came', 'upheld');
select test.ok('a customer cannot decide their own report', (select status = 'open' and business_id = test.who('plumber') from public.job_reports));
select public.delete_my_account();
select test.server();
select test.ok('a report outlives the account that made it', (select count(*) = 1 and bool_and(customer_id is null and reason = 'Never came') from public.job_reports));

-- One team, one diary: two listings, one business, the same hour
update public.app_settings set instant_booking_on = true;
insert into public.business_listings (id, business_id, name, listing_status, live_booking_enabled, booking_days) values
  ('d0000000-0000-0000-0000-000000000021', test.who('painter'), 'Walls', 'approved', true, '{1,2,3,4,5,6,7}'),
  ('d0000000-0000-0000-0000-000000000022', test.who('painter'), 'Fences', 'approved', true, '{1,2,3,4,5,6,7}');
reset role;
create function test.hour(listing text, n int) returns text language sql as $$
  select format($q$insert into public.service_requests (listing_id, customer_id, company_name, category_name, type, customer_display_name, area, job_details, scheduled_for, status)
    values (%L, %L, 'T', 'P', 'instant', 'A', 'TC', '', %L, 'accepted')$q$, listing, test.who('ana'), current_setting('test.slot')::timestamptz) $$;
grant execute on function test.hour(text, int) to public;
select set_config('test.slot', (select slot_at::text from public.available_slots('d0000000-0000-0000-0000-000000000021') offset 4 limit 1), true);
select test.login('ana');
do $$ begin execute test.hour('d0000000-0000-0000-0000-000000000021', 1); end $$;
select test.refused('one business cannot be in two places at once', test.hour('d0000000-0000-0000-0000-000000000022', 1));
