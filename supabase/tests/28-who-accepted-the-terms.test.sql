-- Each account has the version of the terms it accepted, and when.
select test.login('ana');
select public.record_legal_acceptance('28 December 2026', '2026-12-29 10:00+00');
select test.ok('accepting is recorded with the version and the time', (select version = '28 December 2026' and accepted_at = '2026-12-29 10:00+00' and recorded_at is not null from public.legal_acceptances));
select public.record_legal_acceptance('28 December 2026', '2026-12-30 10:00+00');
select test.ok('sending it again does not move the date', (select count(*) = 1 and min(accepted_at) = '2026-12-29 10:00+00' from public.legal_acceptances));
select public.record_legal_acceptance('1 March 2027', now() + interval '1 year');
select test.ok('new terms get a record of their own, never dated in the future', (select count(*) = 2 and max(accepted_at) <= now() from public.legal_acceptances));
select test.refused('nobody can change a record', $$update public.legal_acceptances set accepted_at = now()$$);
select test.refused('or remove one', $$delete from public.legal_acceptances$$);
select test.refused('or write one for somebody else', $$insert into public.legal_acceptances (user_id, version, accepted_at) values (test.who('ben'), 'x', now())$$);

select test.login('ben');
select test.ok('other people cannot see it', (select count(*) = 0 from public.legal_acceptances));
select test.login('admin');
select test.ok('admins can', (select count(*) = 2 from public.legal_acceptances where user_id = test.who('ana')));

select set_config('request.jwt.claim.sub', '', true), set_config('role', 'anon', true);
select test.refused('it needs a login', $$select public.record_legal_acceptance('28 December 2026')$$);

reset role;
insert into auth.users (id, email) values ('a0000000-0000-0000-0000-000000000028', 'gone@test');
insert into public.legal_acceptances (user_id, version, accepted_at) values ('a0000000-0000-0000-0000-000000000028', 'x', now());
delete from auth.users where id = 'a0000000-0000-0000-0000-000000000028';
select test.ok('it goes when the account is deleted', not exists (select 1 from public.legal_acceptances where version = 'x'));
