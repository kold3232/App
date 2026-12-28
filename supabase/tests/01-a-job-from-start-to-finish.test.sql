-- The path every customer and business takes, done the way the app does it.
select test.login('ben');
insert into public.service_requests (id, listing_id, customer_id, company_name, category_name, type, customer_display_name, area, job_details, status)
  values ('f0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', test.who('ben'), 'Test Plumbing', 'Plumbers', 'quote', 'Ben T.', 'South District', 'Pipe has split', 'pending');
insert into public.service_request_contacts (request_id, customer_name, phone, address)
  values ('f0000000-0000-0000-0000-000000000001', 'Ben Test', '54000002', '2 Test Road');
insert into public.chat_messages (request_id, sender, kind, text)
  values ('f0000000-0000-0000-0000-000000000001', 'customer', 'text', 'Pipe has split');
select test.ok('a customer can send a job', exists (select 1 from public.service_requests where id = 'f0000000-0000-0000-0000-000000000001'));

select test.login('plumber');
select test.ok('the business can see it', exists (select 1 from public.service_requests where id = 'f0000000-0000-0000-0000-000000000001'));
select test.ok('but not the phone number or address yet', not exists (select 1 from public.service_request_contacts where request_id = 'f0000000-0000-0000-0000-000000000001'));

select test.login('painter');
select test.ok('another business cannot see it at all', not exists (select 1 from public.service_requests where id = 'f0000000-0000-0000-0000-000000000001'));
select test.ok('or read its chat', not exists (select 1 from public.chat_messages where request_id = 'f0000000-0000-0000-0000-000000000001'));

select test.login('plumber');
insert into public.chat_messages (request_id, sender, kind, amount) values ('f0000000-0000-0000-0000-000000000001', 'business', 'quote', 85);
select test.ok('the business can quote in the chat', exists (select 1 from public.chat_messages where request_id = 'f0000000-0000-0000-0000-000000000001' and kind = 'quote'));
select test.ok('which counts as a reply', (select first_business_reply_at is not null from public.service_requests where id = 'f0000000-0000-0000-0000-000000000001'));

select test.server();
select public.record_quote_acceptance((select id from public.chat_messages where request_id = 'f0000000-0000-0000-0000-000000000001' and kind = 'quote'), test.who('ben'), 'What Ben saw', '{"I agree"}');
select test.login('ben');
select test.ok('the customer can accept the quote', (select quote_accepted and quoted_amount = 85 from public.service_requests where id = 'f0000000-0000-0000-0000-000000000001'));

select test.login('plumber');
select test.ok('which unlocks the phone number and address', exists (select 1 from public.service_request_contacts where request_id = 'f0000000-0000-0000-0000-000000000001'));
update public.service_requests set status = 'accepted', scheduled_for = now() + interval '1 day' where id = 'f0000000-0000-0000-0000-000000000001';
update public.service_requests set status = 'completed', job_value = 85, commission = 8.5 where id = 'f0000000-0000-0000-0000-000000000001';
select test.ok('the business can finish the job', (select status = 'completed' and job_value = 85 from public.service_requests where id = 'f0000000-0000-0000-0000-000000000001'));

select test.login('ben');
insert into public.reviews (request_id, listing_id, customer_id, rating, comment)
  values ('f0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', test.who('ben'), 5, 'Turned up on time');
select test.ok('and the customer can review it', exists (select 1 from public.reviews where request_id = 'f0000000-0000-0000-0000-000000000001'));
