-- One account cannot flood RockServ.
create function test.ask(listing text default 'd0000000-0000-0000-0000-000000000001', at timestamptz default null) returns void language sql as $$
  insert into public.service_requests (listing_id, customer_id, company_name, category_name, type, customer_display_name, area, job_details, created_at)
  values (listing::uuid, auth.uid(), 'T', 'T', 'quote', 'T.', 'TC', 'limit', coalesce(at, now())) $$;
create function test.say(sender text, n int default 1) returns void language sql as $$
  insert into public.chat_messages (request_id, sender, kind, text) select 'e0000000-0000-0000-0000-000000000003', sender, 'text', 'Hi' from generate_series(1, n) $$;
grant execute on all functions in schema test to anon, authenticated, service_role;

select test.login('ben');
select test.ask(at => now() - interval '9 days');
select test.ok('nobody can make a request look older than it is', (select created_at = now() from public.service_requests where job_details = 'limit'));
select test.ask() from generate_series(1, 4);
select test.refused('a business that has not answered is not sent a sixth', $$select test.ask()$$);
select test.ask('d0000000-0000-0000-0000-000000000002');
select test.ok('another business can still be asked', true);
select test.server();
update public.service_requests set first_business_reply_at = now() where job_details = 'limit';
select test.login('ben');
do $$ begin for i in 1..14 loop
  perform test.ask('d0000000-0000-0000-0000-000000000002');
  -- Answered as they go, so only the daily limit is being tested.
  perform test.server(); update public.service_requests set first_business_reply_at = now() where job_details = 'limit'; perform test.login('ben');
end loop; end $$;
select test.ok('20 in a day are fine', (select count(*) = 20 from public.service_requests where job_details = 'limit'));
select test.refused('the 21st is not', $$select test.ask('d0000000-0000-0000-0000-000000000002')$$);
select test.login('ana');
select test.ask();
select test.ok('other people are not affected', true);
select test.server();
update public.service_requests set created_at = now() - interval '25 hours' where job_details = 'limit';
select test.login('ben');
select test.ask();
select test.ok('and the next day it is fine again', true);

select test.login('ana');
select test.say('customer', 60);
select test.refused('a customer cannot send 61 messages in ten minutes', $$select test.say('customer')$$);
select test.login('plumber');
select test.say('business', 60);
select test.ok('which does not stop the business answering', true);
select test.refused('up to the same limit', $$select test.say('business')$$);
select test.server();
update public.chat_messages set created_at = now() - interval '11 minutes' where text = 'Hi';
select test.login('ana');
select test.say('customer');
select test.ok('ten minutes later it is fine again', true);
