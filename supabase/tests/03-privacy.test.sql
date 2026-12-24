-- Who can see and touch what.
select test.login('ben');
select test.ok('customers cannot see each other', (select count(*) = 1 from public.customers));
select test.ok('or each other''s jobs', not exists (select 1 from public.service_requests where customer_id = test.who('ana')));
select test.ok('or anybody''s address', not exists (select 1 from public.service_request_contacts));
select test.ok('customers see approved businesses', exists (select 1 from public.business_listings where name = 'Test Plumbing'));
select test.ok('and not ones waiting for approval', not exists (select 1 from public.business_listings where name = 'Still Waiting'));
select test.refused('nobody can make themselves an admin', $$insert into public.admins (id) values (test.who('ben'))$$);
select test.refused('phone numbers are kept out of the chat until a quote is accepted',
  $$insert into public.chat_messages (request_id, sender, kind, text) values ('e0000000-0000-0000-0000-000000000003', 'customer', 'text', 'ring me on 54000002')$$);
select test.ok('the access code cannot be read', not exists (select 1 from public.app_access_codes));

select test.login('admin');
select test.ok('an admin can see every job', (select count(*) >= 3 from public.service_requests));
