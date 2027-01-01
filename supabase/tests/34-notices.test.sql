-- Only an admin can push a notice to businesses and customers, and only once.
insert into public.push_tokens (token, user_id) values ('plumber-phone', test.who('plumber')), ('ana-phone', test.who('ana'));

select test.login('admin');
select test.ok('an admin sees the approved businesses, and not the one still waiting',
  (select array_agg(name order by name) = '{Test Painting,Test Plumbing}' from public.notice_audience()));
select test.ok('with their categories', (select category_ids = '{plumbers}' from public.notice_audience() where name = 'Test Plumbing'));
select test.ok('and who has a phone', (select bool_and(has_phone = (name = 'Test Plumbing')) from public.notice_audience()));
select test.refused('an admin cannot skip the server', $$select public.start_notice(gen_random_uuid(), test.who('admin'), 'news', 'Hi', 'There', array[test.who('plumber')], null)$$);
select test.refused('or write the record by hand', $$insert into public.notices (id, kind, title, body, business_ids) values (gen_random_uuid(), 'news', 'Hi', 'There', '{}')$$);

select test.login('plumber');
select test.refused('a business cannot see the list', $$select * from public.notice_audience()$$);
select test.refused('or send one', $$select public.start_notice(gen_random_uuid(), test.who('admin'), 'news', 'Hi', 'There', array[test.who('painter')], null)$$);
select test.login('ana');
select test.refused('nor can a customer', $$select * from public.notice_audience()$$);
select test.visitor();
select test.refused('nor a visitor', $$select * from public.notice_audience()$$);

select test.server();
select test.refused('the server will not send for somebody who is not an admin',
  $$select public.start_notice(gen_random_uuid(), test.who('plumber'), 'news', 'Hi', 'There', array[test.who('painter')], null)$$);
create temp table went on commit drop as
  select public.start_notice('f0000000-0000-0000-0000-000000000001', test.who('admin'), 'news', 'We open Friday', 'Check your prices.',
    array[test.who('plumber'), test.who('painter'), test.who('waiting'), test.who('ana')], null) as r;
select test.ok('it goes', (select r ->> 'status' = 'go' from went));
select test.ok('to approved businesses only, never a customer', (select (r ->> 'businesses')::int = 2 from went));
select test.ok('on the phones they have', (select r -> 'phones' = jsonb_build_array(jsonb_build_object('token', 'plumber-phone', 'user_id', test.who('plumber'), 'business', true)) from went));
select test.ok('pressing Send twice sends once', public.start_notice('f0000000-0000-0000-0000-000000000001', test.who('admin'), 'news', 'We open Friday', 'Check your prices.', array[test.who('plumber')], null) ->> 'status' = 'already');
select test.ok('the same words again are stopped', public.start_notice(gen_random_uuid(), test.who('admin'), 'news', 'we open friday', 'Check your prices.', array[test.who('plumber')], null) ->> 'status' = 'same_words');
update public.notices set outcome = 'failed';
select test.ok('unless the first one failed', public.start_notice(gen_random_uuid(), test.who('admin'), 'news', 'We open Friday', 'Check your prices.', array[test.who('plumber')], null) ->> 'status' = 'go');
select test.ok('a business still waiting gets nothing', public.start_notice(gen_random_uuid(), test.who('admin'), 'news', 'Hi', 'There', array[test.who('waiting')], null) ->> 'status' = 'nobody');

select test.login('admin');
select test.ok('the record says what was sent and who sent it',
  (select count(*) = 2 and bool_and(title = 'We open Friday' and sent_by = test.who('admin') and sent_by_email = 'admin@test') from public.notices));
select test.refused('and cannot be changed', $$update public.notices set body = 'Something else'$$);
select test.refused('or deleted', $$delete from public.notices$$);
select test.login('plumber');
select test.ok('a business cannot read it', (select count(*) = 0 from public.notices));

select test.server();
update public.businesses set business_status = 'suspended' where id = test.who('plumber');
select test.login('admin');
select test.ok('a suspended business drops off the list', (select count(*) = 1 from public.notice_audience()));

-- Customers. Ana has asked for jobs, Ben has not. The painter books things too.
select test.server();
insert into public.customers (id, name, email, phone, address) values (test.who('painter'), 'Pat', 'painter@test', '1', '1'), (test.who('plumber'), 'Paul', 'plumber@test', '1', '1');
insert into public.push_tokens (token, user_id) values ('painter-phone', test.who('painter'));
select test.login('admin');
select test.ok('an admin sees how many customers are in each group, without the suspended one',
  (select jsonb_object_agg(grp, array[people, with_phone, offers]) = '{"asked": [1, 1, 0], "new": [2, 1, 0]}' from public.notice_customer_counts()));
select test.ok('and that the painter is one of them', (select customer_grp = 'new' from public.notice_audience() where name = 'Test Painting'));
select test.refused('but not who they are', $$select * from public.notice_customers()$$);
select test.login('plumber');
select test.refused('a business cannot count customers', $$select * from public.notice_customer_counts()$$);
select test.server();
create temp table both_kinds on commit drop as
  select public.start_notice('f0000000-0000-0000-0000-000000000002', test.who('admin'), 'news', 'New terms', 'Read them.', array[test.who('painter')], 'all') as r;
select test.ok('somebody who is both counts once, as a business', (select r ->> 'businesses' = '1' and r ->> 'customers' = '2' from both_kinds));
select test.ok('and their phone buzzes once', (select jsonb_array_length(r -> 'phones') = 2 and r -> 'phones' @> '[{"token": "painter-phone", "business": true}, {"token": "ana-phone", "business": false}]' from both_kinds));
select test.ok('the same words to some of the same customers are stopped', public.start_notice(gen_random_uuid(), test.who('admin'), 'news', 'New terms', 'Read them.', '{}', 'asked') ->> 'status' = 'same_words');
select test.ok('one group of customers only gets that group',
  (select r ->> 'customers' = '1' and r ->> 'businesses' = '0' from public.start_notice(gen_random_uuid(), test.who('admin'), 'news', 'Hello', 'There', '{}', 'asked') r));
select test.ok('the other group can have the same words', public.start_notice(gen_random_uuid(), test.who('admin'), 'news', 'Hello', 'There', '{}', 'new') ->> 'status' = 'go');
select test.ok('no customers unless asked for', (select r ->> 'customers' = '0' from public.start_notice(gen_random_uuid(), test.who('admin'), 'news', 'Just', 'You', array[test.who('painter')], null) r));
select test.refused('a made-up group is refused', $$select public.start_notice(gen_random_uuid(), test.who('admin'), 'news', 'Hi', 'You', array[test.who('painter')], 'everyone')$$);

-- Offers only go to people who agreed.
select test.server();
select test.ok('nobody has agreed to start with, so an offer goes nowhere',
  public.start_notice(gen_random_uuid(), test.who('admin'), 'offer', 'Half price', 'This week.', array[test.who('painter')], 'all') ->> 'status' = 'nobody');
select test.login('ana');
select public.set_offers(true, 'Send me offers');
select public.set_offers(true, 'Send me offers');
select test.ok('agreeing is written down once, with the words', (select count(*) = 1 and bool_and(agreed and place = 'settings' and wording = 'Send me offers') from public.offer_choices));
select test.refused('nobody can write the record by hand', $$insert into public.offer_choices (user_id, agreed, place, wording) values (test.who('ben'), true, 'settings', 'x')$$);
select test.refused('or change it', $$update public.offer_choices set chosen_at = now() - interval '1 year'$$);
select test.refused('or ask about somebody else', $$select public.wants_offers(test.who('ben'))$$);
select test.login('ben');
select test.ok('or see somebody else''s', (select count(*) = 0 from public.offer_choices));
select test.login('admin');
select test.ok('an admin sees how many agreed', (select jsonb_object_agg(grp, array[offers, offers_with_phone]) = '{"asked": [1, 1], "new": [0, 0]}' from public.notice_customer_counts()));
select test.server();
select test.ok('an offer goes only to the one who agreed',
  (select r ->> 'customers' = '1' and r ->> 'businesses' = '0' and r #>> '{phones,0,token}' = 'ana-phone'
   from public.start_notice(gen_random_uuid(), test.who('admin'), 'offer', 'Half price', 'This week.', array[test.who('painter')], 'all') r));
select test.login('ana');
select public.set_offers(false, 'Send me offers');
select test.ok('turning it off is written down too', (select count(*) = 2 from public.offer_choices));
select test.server();
select test.ok('and offers stop at once',
  public.start_notice(gen_random_uuid(), test.who('admin'), 'offer', 'Last day', 'Today.', '{}', 'all') ->> 'status' = 'nobody');
select test.ok('but news still goes',
  public.start_notice(gen_random_uuid(), test.who('admin'), 'news', 'Last day', 'Today.', '{}', 'asked') ->> 'status' = 'go');
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-0000-0000-000000000008', 'ticked@test', '{"offers_wording": "Send me offers"}'),
  ('a0000000-0000-0000-0000-000000000009', 'not-ticked@test', '{}');
select test.ok('the box ticked at sign-up counts from the start', public.wants_offers('a0000000-0000-0000-0000-000000000008'));
select test.ok('left empty, it does not', not public.wants_offers('a0000000-0000-0000-0000-000000000009'));
