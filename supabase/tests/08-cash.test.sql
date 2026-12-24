-- Jobs are paid by card, so nobody arranges cash in the chat.
create function test.say(who text, words text) returns text language sql as $$
  select format('insert into public.chat_messages (request_id, sender, kind, text) values (%L, %L, ''text'', %L)', 'e0000000-0000-0000-0000-000000000003', who, words) $$;

select test.login('ana');
select test.refused('a customer cannot ask to pay cash', test.say('customer', 'Can I pay cash?'));
select test.refused('however it is put', test.say('customer', 'is CASH ok on the day'));
select test.refused('or in Spanish', test.say('customer', 'puedo pagar en efectivo?'));
select test.refused('or in the job description', $$update public.service_requests set job_details = 'Will pay cash' where id = 'e0000000-0000-0000-0000-000000000003'$$);
do $$ begin execute test.say('customer', 'My cash register is broken'); execute test.say('customer', 'Can I pay by card?'); end $$;
select test.ok('ordinary messages still go through', (select count(*) = 2 from public.chat_messages where request_id = 'e0000000-0000-0000-0000-000000000003'));

select test.login('plumber');
select test.refused('a business cannot ask for it either', test.say('business', '10% off for cash'));
