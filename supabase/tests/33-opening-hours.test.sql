-- Opening hours: public to read, only the business itself can set them.
create function test.week(day text) returns jsonb language sql immutable as $$
  select jsonb_build_array(day::jsonb, null, null, null, null, null, null) $$;

select test.login('plumber');
insert into public.business_hours (business_id, hours) values (test.who('plumber'), test.week('[540, 1020]'))
  on conflict (business_id) do update set hours = excluded.hours;
insert into public.business_hours (business_id, hours) values (test.who('plumber'), test.week('[0, 1440]'))
  on conflict (business_id) do update set hours = excluded.hours, updated_at = now();
select test.ok('a business sets its hours and changes them', (select hours -> 0 = '[0, 1440]' from public.business_hours where business_id = test.who('plumber')));
select test.refused('it cannot close before it opens', $$update public.business_hours set hours = test.week('[1020, 540]')$$);
select test.refused('or send something that is not a time', $$update public.business_hours set hours = test.week('["9", "17"]')$$);
select test.refused('or send a short week', $$update public.business_hours set hours = '[null]'$$);
select test.refused('or send nonsense', $$update public.business_hours set hours = '{"1": 2}'$$);
select test.refused('or set another business''s hours', $$insert into public.business_hours (business_id, hours) values (test.who('painter'), test.week('null'))$$);

select test.login('waiting');
insert into public.business_hours (business_id, hours) values (test.who('waiting'), test.week('[540, 1020]'));
select test.ok('a business waiting for approval can set its own', (select count(*) = 1 from public.business_hours where business_id = test.who('waiting')));

select test.login('painter');
select test.refused('a business cannot change somebody else''s', $$update public.business_hours set hours = test.week('null')$$);

select test.login('ben');
select test.ok('a customer sees the hours of open businesses only', (select array_agg(business_id) = array[test.who('plumber')] from public.business_hours));
select test.refused('and cannot set any', $$insert into public.business_hours (business_id, hours) values (test.who('ben'), test.week('null'))$$);

select test.visitor();
select test.ok('so does a visitor', (select count(*) = 1 from public.business_hours));
select test.refused('who cannot change them', $$update public.business_hours set hours = test.week('null')$$);
