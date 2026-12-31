-- A phone an admin has signed in on keeps getting the team's alerts.
select test.login('admin');
select public.register_push_token('phone-1');
select test.ok('an admin signing in puts the phone on the team list', (select enabled from public.admin_devices where token = 'phone-1'));

select test.login('ana');
select public.register_push_token('phone-1');
select public.register_push_token('phone-2');
select test.ok('a customer cannot see the list', (select count(*) = 0 from public.admin_devices));
select test.refused('or add a phone to it', $$select public.set_admin_device('phone-2', true)$$);
select test.refused('or write to it directly', $$insert into public.admin_devices (token, admin_id) values ('phone-2', test.who('admin'))$$);
select test.refused('or take a phone off it', $$delete from public.admin_devices where token = 'phone-1'$$);

select test.server();
select test.ok('signing in as a customer moves the phone to the customer', (select user_id = test.who('ana') from public.push_tokens where token = 'phone-1'));
select test.ok('and it still gets admin alerts', (select admin_id = test.who('admin') and enabled from public.admin_devices where token = 'phone-1'));
select test.ok('a phone no admin has used does not', not exists (select 1 from public.admin_devices where token = 'phone-2'));

select test.login('admin');
select public.set_admin_device('phone-1', false);
select public.register_push_token('phone-1');
select test.ok('switched off stays off when the app is opened again', (select not enabled from public.admin_devices where token = 'phone-1'));
select public.set_admin_device('phone-1', true);
select test.ok('and can be switched back on', (select enabled from public.admin_devices where token = 'phone-1'));
select public.register_push_token('phone-3');
delete from public.admin_devices where token <> 'phone-1';
select test.ok('an admin can take a lost phone off', (select count(*) = 1 from public.admin_devices));

reset role;
delete from public.admins where id = test.who('admin');
select test.ok('somebody who is no longer an admin gets nothing', not exists (select 1 from public.admin_devices));
