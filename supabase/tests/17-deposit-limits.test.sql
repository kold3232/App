-- Deposits: only from £250, never more than a quarter.
select test.server();
update public.service_requests set status = 'accepted', quoted_amount = 249.99, quote_accepted = true, quote_accepted_at = now() where id = 'e0000000-0000-0000-0000-000000000003';
select test.login('plumber');
select test.refused('no deposit on a £249.99 quote', $$update public.service_requests set deposit_amount = 10 where id = 'e0000000-0000-0000-0000-000000000003'$$);

select test.server();
update public.service_requests set quoted_amount = 250 where id = 'e0000000-0000-0000-0000-000000000003';
select test.login('plumber');
select test.refused('£62.51 on £250 is too much', $$update public.service_requests set deposit_amount = 62.51 where id = 'e0000000-0000-0000-0000-000000000003'$$);
update public.service_requests set deposit_amount = 62.50, deposit_requested_at = now() where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('£62.50 on £250 is fine', (select deposit_amount = 62.50 from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));

select test.server();
select test.refused('not even the server can go over', $$update public.service_requests set deposit_amount = 100 where id = 'e0000000-0000-0000-0000-000000000003'$$);
update public.service_requests set quoted_amount = 1000 where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('a higher price keeps the deposit asked for', (select deposit_amount = 62.50 from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));
update public.service_requests set quoted_amount = 240 where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('a price too low for one drops it', (select deposit_amount is null and deposit_requested_at is null from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));
update public.service_requests set quoted_amount = 400 where id = 'e0000000-0000-0000-0000-000000000003';
update public.service_requests set deposit_amount = 100, deposit_paid_at = now() where id = 'e0000000-0000-0000-0000-000000000003';
update public.service_requests set quoted_amount = 240 where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('one already paid is left alone', (select deposit_amount = 100 from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));
