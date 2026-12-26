-- A business cancelling a job it had accepted, with a deposit already paid.
select test.server();
update public.service_requests set status = 'accepted', quoted_amount = 200, quote_accepted = true, deposit_amount = 50, deposit_paid_at = now()
  where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('the server''s own changes are kept', (select status = 'accepted' from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));

select test.login('plumber');
select test.refused('a business cannot decline a job and keep the deposit',
  $$update public.service_requests set status = 'declined' where id = 'e0000000-0000-0000-0000-000000000003'$$);
update public.service_requests set cancelled_at = now() where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('or mark it cancelled without the refund', (select cancelled_at is null from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));

select test.login('ana');
update public.service_requests set cancelled_at = now(), status = 'declined' where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('nor can the customer', (select cancelled_at is null and status = 'accepted' from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));

select test.server();
update public.service_requests set status = 'declined', cancelled_at = now(), deposit_paid_at = null where id = 'e0000000-0000-0000-0000-000000000003';
select test.login('plumber');
update public.service_requests set status = 'completed', job_value = 200, cancelled_at = null where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('a cancelled job stays cancelled', (select status = 'declined' and cancelled_at is not null from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));

select test.server();
update public.service_requests set commission_paid = true where id = 'e0000000-0000-0000-0000-000000000002';
select test.ok('commission is recorded as paid once Stripe says so', (select commission_paid from public.service_requests where id = 'e0000000-0000-0000-0000-000000000002'));
