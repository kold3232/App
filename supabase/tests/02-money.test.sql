-- Things that would cost somebody money if they stopped being true.
select test.login('ana');
update public.service_requests set job_value = 1, status = 'pending' where id = 'e0000000-0000-0000-0000-000000000002';
select test.ok('a customer cannot change what a finished job costs', (select job_value = 100 and status = 'completed' from public.service_requests where id = 'e0000000-0000-0000-0000-000000000002'));
select test.refused('a customer cannot mark a payment as made',
  $$insert into public.job_payments (request_id, kind, amount, status) values ('e0000000-0000-0000-0000-000000000002', 'final', 100, 'paid')$$);
update public.service_requests set deposit_paid_at = now() where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('or say a deposit was paid', (select deposit_paid_at is null from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));

-- A job from before accepting meant paying, with a deposit still to come.
select test.server();
update public.service_requests set quoted_amount = 200, quote_accepted = true, quote_accepted_at = now(), status = 'accepted', deposit_amount = 50, deposit_requested_at = now() where id = 'e0000000-0000-0000-0000-000000000003';

select test.login('plumber');
update public.service_requests set quoted_amount = 9999 where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('a business cannot change the price that was agreed', (select quoted_amount = 200 from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));
select test.refused('asking for a deposit is switched off', $$update public.service_requests set deposit_amount = 60 where id = 'e0000000-0000-0000-0000-000000000003'$$);
update public.service_requests set status = 'completed', job_value = 220, commission = 22 where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('a job accepted the old way can still be finished the old way', (select status = 'completed' and job_value = 220 from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));

select test.server();
insert into public.job_payments (request_id, kind, amount, commission, status, stripe_payment_intent_id) values ('e0000000-0000-0000-0000-000000000002', 'final', 100, 10, 'paid', 'pi_test_1');
select test.refused('the same bill cannot be paid twice',
  $$insert into public.job_payments (request_id, kind, amount, commission, status, stripe_payment_intent_id) values ('e0000000-0000-0000-0000-000000000002', 'final', 100, 10, 'paid', 'pi_test_2')$$);

select test.login('painter');
select test.ok('another business cannot see the payment', not exists (select 1 from public.job_payments));
select test.login('ana');
select test.ok('the customer who paid can', exists (select 1 from public.job_payments));
