-- The database's side of a customer cancelling, and of the extra timers.
select test.login('ana');
update public.service_requests set cancelled_by = 'business', cancelled_at = now() where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('a customer cannot say the business cancelled', (select cancelled_by is null and cancelled_at is null from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));
select test.server();
update public.service_requests set status = 'declined', cancelled_at = now(), cancelled_by = 'customer' where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('the server can record that they did', (select cancelled_by = 'customer' from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));
reset role;
select test.ok('every timer is on, each with its own key', (select count(*) = 4 from cron.job j join private.timer_keys k on k.name = j.jobname where j.active)
  and (select count(distinct key) = count(*) from private.timer_keys));
