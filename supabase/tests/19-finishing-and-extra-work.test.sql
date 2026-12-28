-- A job never costs more than the customer agreed to.
create function test.say(price numeric, words text, later int, deposit numeric default null) returns text language sql as $$
  select format('insert into public.chat_messages (request_id, sender, kind, amount, text, deposit_amount, created_at) values (%L, ''business'', ''quote'', %L, %L, %L, now() + make_interval(secs => %s))',
    'e0000000-0000-0000-0000-000000000003', price, words, deposit, later) $$;
create function test.newest() returns uuid language sql as $$
  select id from public.chat_messages where request_id = 'e0000000-0000-0000-0000-000000000003' and kind = 'quote' order by created_at desc limit 1 $$;
create function test.finish(price numeric) returns text language sql as $$
  select format('update public.service_requests set status = ''completed'', job_value = %L where id = %L', price, 'e0000000-0000-0000-0000-000000000003') $$;
create view test.job as select * from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003';
grant select on test.job to authenticated, service_role;

select test.login('plumber');
update public.service_requests set status = 'accepted' where id = 'e0000000-0000-0000-0000-000000000003';
select test.refused('no finishing without an accepted quote', test.finish(100));
do $$ begin execute test.say(1500, 'ignored', 1, 375); end $$;
select test.ok('the list knows a quote is waiting', (select open_quote_amount = 1500 from test.job));
update public.service_requests set open_quote_amount = 5 where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('and nobody can change that figure', (select open_quote_amount = 1500 from test.job));

select test.server();
select public.record_quote_acceptance(test.newest(), test.who('ana'), 'x', '{}');
insert into public.job_payments (request_id, kind, amount, commission, status, stripe_payment_intent_id) values ('e0000000-0000-0000-0000-000000000003', 'deposit', 375, 0, 'paid', 'pi_dep');
select public.book_quote_acceptance(id) from public.quote_acceptances;
select test.ok('booked, and nothing is waiting any more', (select status = 'accepted' and quote_accepted and open_quote_amount is null from test.job));

select test.login('plumber');
select test.refused('extra work has no deposit', test.say(300, 'Second radiator', 2, 50));
select test.refused('and has to say what it is', test.say(300, null, 2));
select test.refused('without a phone number in it', test.say(300, 'Call me on 54000009', 2));
select test.refused('more than agreed is refused', test.finish(1500.01));
do $$ begin execute test.say(300, 'Second radiator', 2); end $$;
select test.refused('even with the extra sent but not accepted', test.finish(1800));

select test.server();
select test.ok('accepting the extra adds it', (public.record_quote_acceptance(test.newest(), test.who('ana'), 'y', '{}') ->> 'booked') = 'true');
select test.ok('to the total, and leaves the deposit', (select quoted_amount = 1800 and deposit_amount = 375 and deposit_paid_at is not null from test.job));
select test.ok('it cannot be added twice', public.record_quote_acceptance(test.newest(), test.who('ana'), 'y', '{}') ? 'error');
select test.ok('still 1800', (select quoted_amount = 1800 from test.job));

select test.login('plumber');
select test.refused('less than the deposit is refused', test.finish(300));
select test.refused('or leaving pennies', test.finish(375.10));
update public.service_requests set status = 'completed', job_value = 1200 where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('less than agreed is fine', (select status = 'completed' and job_value = 1200 from test.job));
select test.server();
insert into public.job_payments (request_id, kind, amount, commission, status, stripe_payment_intent_id) values ('e0000000-0000-0000-0000-000000000003', 'final', 825, 0, 'paid', 'pi_fin');
select test.login('plumber');
select test.refused('and once paid the price is fixed', test.finish(1100));
