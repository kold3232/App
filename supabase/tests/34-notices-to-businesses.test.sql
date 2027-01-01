-- Only an admin can push a notice to businesses, and only once.
insert into public.push_tokens (token, user_id) values ('plumber-phone', test.who('plumber')), ('ana-phone', test.who('ana'));

select test.login('admin');
select test.ok('an admin sees the approved businesses, and not the one still waiting',
  (select array_agg(name order by name) = '{Test Painting,Test Plumbing}' from public.notice_audience()));
select test.ok('with their categories', (select category_ids = '{plumbers}' from public.notice_audience() where name = 'Test Plumbing'));
select test.ok('and who has a phone', (select bool_and(has_phone = (name = 'Test Plumbing')) from public.notice_audience()));
select test.refused('an admin cannot skip the server', $$select public.start_business_notice(gen_random_uuid(), test.who('admin'), 'Hi', 'There', array[test.who('plumber')])$$);
select test.refused('or write the record by hand', $$insert into public.business_notices (id, title, body, business_ids) values (gen_random_uuid(), 'Hi', 'There', '{}')$$);

select test.login('plumber');
select test.refused('a business cannot see the list', $$select * from public.notice_audience()$$);
select test.refused('or send one', $$select public.start_business_notice(gen_random_uuid(), test.who('admin'), 'Hi', 'There', array[test.who('painter')])$$);
select test.login('ana');
select test.refused('nor can a customer', $$select * from public.notice_audience()$$);
select test.visitor();
select test.refused('nor a visitor', $$select * from public.notice_audience()$$);

select test.server();
select test.refused('the server will not send for somebody who is not an admin',
  $$select public.start_business_notice(gen_random_uuid(), test.who('plumber'), 'Hi', 'There', array[test.who('painter')])$$);
create temp table went on commit drop as
  select public.start_business_notice('f0000000-0000-0000-0000-000000000001', test.who('admin'), 'We open Friday', 'Check your prices.',
    array[test.who('plumber'), test.who('painter'), test.who('waiting'), test.who('ana')]) as r;
select test.ok('it goes', (select r ->> 'status' = 'go' from went));
select test.ok('to approved businesses only, never a customer', (select (r ->> 'businesses')::int = 2 from went));
select test.ok('on the phones they have', (select r -> 'phones' = jsonb_build_array(jsonb_build_object('token', 'plumber-phone', 'business_id', test.who('plumber'))) from went));
select test.ok('pressing Send twice sends once', public.start_business_notice('f0000000-0000-0000-0000-000000000001', test.who('admin'), 'We open Friday', 'Check your prices.', array[test.who('plumber')]) ->> 'status' = 'already');
select test.ok('the same words again are stopped', public.start_business_notice(gen_random_uuid(), test.who('admin'), 'we open friday', 'Check your prices.', array[test.who('plumber')]) ->> 'status' = 'same_words');
update public.business_notices set outcome = 'failed';
select test.ok('unless the first one failed', public.start_business_notice(gen_random_uuid(), test.who('admin'), 'We open Friday', 'Check your prices.', array[test.who('plumber')]) ->> 'status' = 'go');
select test.ok('a business still waiting gets nothing', public.start_business_notice(gen_random_uuid(), test.who('admin'), 'Hi', 'There', array[test.who('waiting')]) ->> 'status' = 'nobody');

select test.login('admin');
select test.ok('the record says what was sent and who sent it',
  (select count(*) = 2 and bool_and(title = 'We open Friday' and sent_by = test.who('admin') and sent_by_email = 'admin@test') from public.business_notices));
select test.refused('and cannot be changed', $$update public.business_notices set body = 'Something else'$$);
select test.refused('or deleted', $$delete from public.business_notices$$);
select test.login('plumber');
select test.ok('a business cannot read it', (select count(*) = 0 from public.business_notices));

select test.server();
update public.businesses set business_status = 'suspended' where id = test.who('plumber');
select test.login('admin');
select test.ok('a suspended business drops off the list', (select count(*) = 1 from public.notice_audience()));
