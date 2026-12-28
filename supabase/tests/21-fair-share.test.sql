-- A customer cancelling after work has started.
select test.server();
update public.service_requests set status = 'accepted', quoted_amount = 400, quote_accepted = true, share_asked_at = now() where id = 'e0000000-0000-0000-0000-000000000003';
select test.login('plumber');
select test.refused('a business cannot finish a job the customer is cancelling', $$update public.service_requests set status = 'completed', job_value = 400 where id = 'e0000000-0000-0000-0000-000000000003'$$);
update public.service_requests set share_asked_at = null, share_settled_at = now() where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('or call it settled', (select share_asked_at is not null and share_settled_at is null from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));
select test.server();
insert into public.job_payments (request_id, kind, amount, refunded_amount, status, stripe_payment_intent_id) values ('e0000000-0000-0000-0000-000000000003', 'deposit', 100, 40, 'paid', 'pi_d');
update public.service_requests set status = 'completed', job_value = 60, share_settled_at = now() where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('the server can settle below the deposit', (select job_value = 60 and status = 'completed' from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));
