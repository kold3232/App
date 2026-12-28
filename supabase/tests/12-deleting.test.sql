-- Deleting an account, and what has to survive it.
-- Ana's jobs with the plumber: e...1 and e...2 finished, e...3 still waiting.
create function test.left(listing uuid) returns bigint language sql security definer as
  $$ select count(*) from public.service_requests where listing_id = listing $$;
create function test.has_login(who text) returns boolean language sql security definer as
  $$ select exists (select 1 from auth.users where id = test.who(who)) $$;
grant execute on all functions in schema test to public;
select test.server();
insert into public.job_payments (request_id, kind, amount, commission, status, paid_at, stripe_payment_intent_id) values
  ('e0000000-0000-0000-0000-000000000001', 'final', 100, 10, 'paid', now(), 'pi_1');
update public.service_requests set commission_paid = true where id = 'e0000000-0000-0000-0000-000000000001';
insert into public.chat_messages (request_id, sender, kind, text) values ('e0000000-0000-0000-0000-000000000001', 'business', 'text', 'All done');

-- Blocked while anything is open
select test.login('plumber');
select test.refused('a business cannot delete its account with a request waiting', 'select public.delete_my_account()');
select test.refused('or its listing', $$delete from public.business_listings where id = 'd0000000-0000-0000-0000-000000000001'$$);
update public.service_requests set status = 'declined' where id = 'e0000000-0000-0000-0000-000000000003';
select test.refused('or with a finished job nobody has paid for', 'select public.delete_my_account()');
select test.login('ana');
select test.refused('nor can the customer who owes it', 'select public.delete_my_account()');
select test.server();
insert into public.job_payments (request_id, kind, amount, commission, status, refunded_at, stripe_payment_intent_id) values
  ('e0000000-0000-0000-0000-000000000002', 'final', 100, 10, 'refunded', now(), 'pi_2');
update public.service_requests set status = 'accepted' where id = 'e0000000-0000-0000-0000-000000000003';
select test.login('plumber');
select test.refused('or a business with a job booked in', 'select public.delete_my_account()');
select test.login('ana');
select test.refused('or the customer waiting for it', 'select public.delete_my_account()');
reset role;
grant usage on schema test to supabase_auth_admin;
set local role supabase_auth_admin;
select test.refused('or RockServ, from the dashboard', $$delete from auth.users where id = test.who('plumber')$$);
reset role;
select test.refused('or the database editor', $$delete from auth.users where id = test.who('plumber')$$);
select test.refused('payment records cannot be swept away with a job', $$delete from public.service_requests where id = 'e0000000-0000-0000-0000-000000000001'$$);
select test.refused('or with a business', $$delete from public.businesses where id = test.who('plumber')$$);
select test.server();
update public.service_requests set status = 'declined' where id = 'e0000000-0000-0000-0000-000000000003';

-- A business that has done jobs
select test.login('ana');
select test.ok('before: the customer sees the listing', exists (select 1 from public.business_listings where name = 'Test Plumbing'));
select test.login('plumber');
select public.delete_my_account();
select test.ok('the login is gone', not test.has_login('plumber'));
select test.ok('every job is still there', test.left('d0000000-0000-0000-0000-000000000001') = 3);
select test.login('ana');
select test.ok('the listing has disappeared', not exists (select 1 from public.business_listings where id = 'd0000000-0000-0000-0000-000000000001'));
select test.ok('the customer still sees the job', exists (select 1 from public.service_requests where id = 'e0000000-0000-0000-0000-000000000001' and company_name = 'Test Plumbing'));
select test.ok('what they paid', exists (select 1 from public.job_payments where stripe_payment_intent_id = 'pi_1' and amount = 100));
select test.ok('and the chat', exists (select 1 from public.chat_messages where text = 'All done'));
select test.refused('nobody can send it a new job', $$insert into public.service_requests (listing_id, customer_id, company_name, category_name, type, customer_display_name, area, job_details)
  values ('d0000000-0000-0000-0000-000000000001', test.who('ana'), 'Test Plumbing', 'Plumbers', 'quote', 'Ana T.', 'TC', 'Hello')$$);
select test.login('admin');
select test.ok('RockServ keeps the name, not the contact details', (select name = 'Test Plumbing' and email = '' and phone = '' and closed_at is not null from public.businesses where id = test.who('plumber')));
update public.businesses set business_status = 'active', is_approved = true where id = test.who('plumber');
select test.login('ben');
select test.ok('and cannot bring the listing back by accident', not exists (select 1 from public.business_listings where id = 'd0000000-0000-0000-0000-000000000001'));

-- A business with nothing to keep
select test.login('painter');
select public.delete_my_account();
select test.login('admin');
select test.ok('a business that never had a job goes completely', not exists (select 1 from public.businesses where id = test.who('painter')) and not test.has_login('painter'));

-- Removed from the dashboard instead of by themselves
reset role;
set local role supabase_auth_admin;
delete from auth.users where id = test.who('waiting');
reset role;
select test.ok('removing a login from the dashboard works the same way', not exists (select 1 from public.businesses where id = test.who('waiting')));

insert into auth.users (id, email) values ('b0000000-0000-0000-0000-000000000009', 'two@test');
insert into public.businesses (id, name, email, phone, is_approved, application_status) values ('b0000000-0000-0000-0000-000000000009', 'Two Trades', 'two@test', '2', true, 'approved');
insert into public.business_listings (id, business_id, name, listing_status) values ('d0000000-0000-0000-0000-000000000010', 'b0000000-0000-0000-0000-000000000009', 'Asked', 'approved');

-- The customer
select test.login('ben');
insert into public.service_requests (id, listing_id, customer_id, company_name, category_name, type, customer_display_name, area, job_details)
  values ('f0000000-0000-0000-0000-000000000009', 'd0000000-0000-0000-0000-000000000010', test.who('ben'), 'Two Trades', 'Painters', 'quote', 'Ben T.', 'TC', 'Never answered');
select public.delete_my_account();
select test.server();
select test.ok('a customer nobody answered can leave, and the request is withdrawn', not test.has_login('ben') and (select status = 'declined' and customer_id is null and customer_display_name = 'Deleted user' from public.service_requests where id = 'f0000000-0000-0000-0000-000000000009'));
select test.login('ana');
select public.delete_my_account();
select test.server();
select test.ok('a customer can leave once nothing is open', not test.has_login('ana') and not exists (select 1 from public.customers where id = test.who('ana')));
select test.ok('taking their name, phone and address with them', not exists (select 1 from public.service_request_contacts c join public.service_requests r on r.id = c.request_id where r.listing_id = 'd0000000-0000-0000-0000-000000000001')
  and (select bool_and(customer_display_name = 'Deleted user') from public.service_requests where listing_id = 'd0000000-0000-0000-0000-000000000001'));
select test.ok('and the payment is still on record', (select status = 'paid' and amount = 100 from public.job_payments where stripe_payment_intent_id = 'pi_1'));

-- One listing of several
reset role;
insert into public.business_listings (id, business_id, name, listing_status) values
  ('d0000000-0000-0000-0000-000000000008', 'b0000000-0000-0000-0000-000000000009', 'Used', 'approved'), ('d0000000-0000-0000-0000-000000000009', 'b0000000-0000-0000-0000-000000000009', 'Unused', 'approved');
insert into public.service_requests (listing_id, company_name, category_name, type, customer_display_name, area, job_details, status) values ('d0000000-0000-0000-0000-000000000008', 'Used', 'P', 'quote', 'X', '', '', 'declined');
select set_config('request.jwt.claim.sub', 'b0000000-0000-0000-0000-000000000009', true), set_config('role', 'authenticated', true);
delete from public.business_listings where business_id = 'b0000000-0000-0000-0000-000000000009';
select test.ok('deleting a listing keeps it only if it had jobs', (select count(*) = 2 and bool_and(name in ('Used', 'Asked') and closed_at is not null) from public.business_listings where business_id = 'b0000000-0000-0000-0000-000000000009'));
update public.business_listings set closed_at = null where name = 'Used';
select test.ok('and the business cannot undo that', (select closed_at is not null from public.business_listings where name = 'Used'));
