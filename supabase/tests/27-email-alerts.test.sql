-- Somebody with no phone to notify is emailed once per chat until they open it.
select test.login('ana');
insert into public.chat_messages (request_id, sender, kind, text) values ('e0000000-0000-0000-0000-000000000003', 'customer', 'text', 'Hello');
select test.refused('nobody can use up somebody else''s email', $$select public.claim_email_alert('e0000000-0000-0000-0000-000000000003', test.who('plumber'), true, now())$$);
select test.refused('or see who was emailed', $$select count(*) from public.email_alerts$$);

-- Everything in a test happens at the same instant, so the times are set by hand.
create function pg_temp.at(minute int) returns timestamptz language sql as $$ select timestamptz '2026-01-01' + minute * interval '1 minute' $$;
create function pg_temp.claim(who text, chat boolean, since timestamptz) returns boolean language sql as
  $$ select public.claim_email_alert('e0000000-0000-0000-0000-000000000003', test.who(who), chat, since) $$;
create function pg_temp.opened(who text, t timestamptz) returns void language sql as $$
  insert into public.chat_reads (request_id, user_id, last_read_at) values ('e0000000-0000-0000-0000-000000000003', test.who(who), t)
  on conflict (request_id, user_id) do update set last_read_at = t $$;
reset role;
update public.chat_messages set created_at = pg_temp.at(1) where request_id = 'e0000000-0000-0000-0000-000000000003';

select test.ok('the business is emailed about a message', pg_temp.claim('plumber', true, null));
select test.ok('but not again while it is unopened', not pg_temp.claim('plumber', true, null));
select test.ok('whatever else happens on that job', not pg_temp.claim('plumber', false, now()));
select test.ok('the customer is not emailed about their own message', not pg_temp.claim('ana', true, null));

update public.email_alerts set sent_at = pg_temp.at(2);
select pg_temp.opened('plumber', pg_temp.at(3));
select test.ok('nor about messages they have read', not pg_temp.claim('plumber', true, null));
update public.chat_messages set created_at = pg_temp.at(4) where request_id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('once it has been opened, the next message is emailed', pg_temp.claim('plumber', true, null));

select pg_temp.opened('ana', pg_temp.at(10));
select test.ok('a customer looking at the chat is not emailed that it was accepted', not pg_temp.claim('ana', false, pg_temp.at(9)));
select test.ok('one who left before that is', pg_temp.claim('ana', false, pg_temp.at(11)));
