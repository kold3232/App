-- Chasing customers who have not paid.
create function test.ask(who text) returns text language sql as $$
  select format('insert into public.service_requests (listing_id, customer_id, company_name, category_name, type, customer_display_name, area, job_details, status) values (%L, %L, ''Test Painting'', ''Painters'', ''quote'', ''x'', ''x'', ''Another job'', ''pending'')',
    'd0000000-0000-0000-0000-000000000002', test.who(who)) $$;
create view test.job as select * from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003';
grant select on test.job to authenticated, service_role;

select test.server();
update public.businesses set stripe_charges_enabled = true where id = test.who('plumber');
select test.ok('jobs finished before this are never chased', not exists (select 1 from public.unpaid_jobs()));
update public.service_requests set status = 'accepted', quoted_amount = 400, quote_accepted = true where id = 'e0000000-0000-0000-0000-000000000003';
select test.login('plumber');
update public.service_requests set status = 'completed', job_value = 400 where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('the clock starts when the job is done', (select payment_due_since is not null from test.job));
update public.service_requests set payment_due_since = now() - interval '30 days', pay_reminders_sent = 3 where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('and the business cannot wind it on', (select payment_due_since > now() - interval '1 minute' and pay_reminders_sent = 0 from test.job));
select test.refused('or see who else owes money', 'select * from public.admin_unpaid_jobs()');
select test.refused('or use the server''s list', 'select * from public.unpaid_jobs()');

select test.server();
insert into public.job_payments (request_id, kind, amount, status, stripe_payment_intent_id) values ('e0000000-0000-0000-0000-000000000003', 'deposit', 100, 'paid', 'pi_d');
update public.service_requests set payment_due_since = now() - interval '6 days 23 hours' where id = 'e0000000-0000-0000-0000-000000000003';
select test.login('ana');
do $$ begin execute test.ask('ana'); end $$;
select test.ok('on day 7 she can still ask', (select count(*) = 1 from public.service_requests where job_details = 'Another job'));
select test.server();
update public.service_requests set payment_due_since = now() - interval '7 days 1 minute' where id = 'e0000000-0000-0000-0000-000000000003';
select test.login('ana');
select test.refused('on day 8 she cannot', test.ask('ana'));
select test.ok('she can see why, less her deposit', (select due = 300 from public.my_overdue_job()));
select test.login('ben');
do $$ begin execute test.ask('ben'); end $$;
select test.ok('it does not touch anybody else', exists (select 1 from public.service_requests where customer_id = test.who('ben')));
select test.login('admin');
select test.ok('the team sees it', (select due = 300 and can_pay from public.admin_unpaid_jobs()));

select test.server();
insert into public.job_reports (request_id, customer_id, business_id, kind, reason) values ('e0000000-0000-0000-0000-000000000003', test.who('ana'), test.who('plumber'), 'problem', 'x');
select test.ok('not while a problem is being looked at', not exists (select 1 from public.unpaid_jobs()));
update public.job_reports set status = 'dismissed';
select test.ok('back once it is settled', exists (select 1 from public.unpaid_jobs()));
update public.job_payments set dispute_status = 'open' where stripe_payment_intent_id = 'pi_d';
select test.ok('not with a card dispute', not exists (select 1 from public.unpaid_jobs()));
update public.job_payments set dispute_status = null where stripe_payment_intent_id = 'pi_d';
insert into public.job_payments (request_id, kind, amount, status, stripe_payment_intent_id) values ('e0000000-0000-0000-0000-000000000003', 'final', 300, 'refunded', 'pi_r');
select test.ok('or when the final payment was refunded', not exists (select 1 from public.unpaid_jobs()));
delete from public.job_payments where stripe_payment_intent_id = 'pi_r';
update public.businesses set stripe_charges_enabled = false where id = test.who('plumber');
select test.login('ana');
do $$ begin execute test.ask('ana'); end $$;
select test.ok('nobody is blocked over a business that cannot be paid', (select count(*) = 2 from public.service_requests where job_details = 'Another job'));
select test.server();
update public.businesses set stripe_charges_enabled = true where id = test.who('plumber');
insert into public.job_payments (request_id, kind, amount, status, stripe_payment_intent_id) values ('e0000000-0000-0000-0000-000000000003', 'final', 300, 'paid', 'pi_f');
select test.login('ana');
do $$ begin execute test.ask('ana'); end $$;
select test.ok('paying clears it straight away', (select count(*) = 3 from public.service_requests where job_details = 'Another job'));
