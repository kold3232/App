-- Quoting and accepting: only the business quotes, only the server accepts, and
-- a deposit has to arrive before anything is booked.
create function test.quote(who text, price numeric, deposit numeric, later int) returns text language sql as $$
  select format('insert into public.chat_messages (request_id, sender, kind, amount, deposit_amount, created_at) values (%L, %L, ''quote'', %L, %L, now() + make_interval(secs => %s))',
    'e0000000-0000-0000-0000-000000000003', who, price, deposit, later) $$;
create function test.newest() returns uuid language sql as $$
  select id from public.chat_messages where request_id = 'e0000000-0000-0000-0000-000000000003' and kind = 'quote' order by created_at desc limit 1 $$;
create function test.accept(quote uuid, who text) returns jsonb language sql as $$
  select public.record_quote_acceptance(quote, test.who(who), 'The exact words', '{"Box one","Box two"}') $$;
create view test.job as select * from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003';
grant usage on schema test to authenticated, service_role;
grant select on test.job to authenticated, service_role;

select test.login('ana');
select test.refused('a customer cannot write a quote as the business', test.quote('business', 1, null, 0));
select test.refused('or as themselves', test.quote('customer', 1, null, 0));
select test.login('plumber');
select test.refused('a business cannot speak for the customer',
  $$insert into public.chat_messages (request_id, sender, kind, text) values ('e0000000-0000-0000-0000-000000000003', 'customer', 'text', 'Yes please')$$);
select test.refused('no deposit on £249.99', test.quote('business', 249.99, 20, 0));
select test.refused('£62.51 on £250 is too much', test.quote('business', 250, 62.51, 0));
select test.server();
delete from public.business_legal_details where business_id = test.who('plumber');
select test.login('plumber');
select test.refused('no quote until the business says who it is', test.quote('business', 250, 62.50, 0));
insert into public.business_legal_details values (test.who('plumber'), 'Test Plumbing Ltd', '1 Main Street', '20000001', 'plumber@test');
select test.ok('it can add that itself', exists (select 1 from public.business_legal_details));
select test.login('ana');
select test.ok('which is not on show to everybody', not exists (select 1 from public.business_legal_details));

select test.login('plumber');
do $$ begin execute test.quote('business', 250, 62.50, 1); end $$;
select test.refused('a deposit cannot be asked for on its own any more', $$update public.service_requests set deposit_amount = 62.50 where id = 'e0000000-0000-0000-0000-000000000003'$$);

select test.login('ana');
select test.refused('the app cannot accept a quote', $$update public.service_requests set quoted_amount = 250, quote_accepted = true where id = 'e0000000-0000-0000-0000-000000000003'$$);
update public.service_requests set quoted_amount = 1 where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('or set the price', (select quoted_amount is null from test.job));
select test.refused('or call the server''s own functions', $$select public.record_quote_acceptance(test.newest(), test.who('ana'), 'x', '{}')$$);
select test.refused('or book it without paying', $$select public.book_quote_acceptance(gen_random_uuid())$$);

select test.server();
select test.ok('somebody else cannot accept it', test.accept(test.newest(), 'ben') ? 'error');
select test.ok('Ana can, but a deposit is due', (test.accept(test.newest(), 'ana') ->> 'booked') = 'false');
select test.ok('so nothing is booked yet', (select not quote_accepted and quoted_amount is null and deposit_paid_at is null from test.job));
select test.login('plumber');
select test.ok('and the phone number is still hidden', not exists (select 1 from public.service_request_contacts where request_id = 'e0000000-0000-0000-0000-000000000003'));

do $$ begin execute test.quote('business', 300, 75, 2); end $$;
select test.server();
select test.ok('a new quote ends the old agreement', (select public.book_quote_acceptance(id) = 'void' from public.quote_acceptances where status = 'replaced'));
select test.ok('and the old quote cannot be accepted', test.accept((select quote_id from public.quote_acceptances), 'ana') ? 'error');
select test.accept(test.newest(), 'ana');
select test.ok('the deposit arrives and it is booked', (select public.book_quote_acceptance(id) = 'booked' from public.quote_acceptances where status = 'waiting'));
select test.ok('at the price agreed', (select quote_accepted and quoted_amount = 300 and deposit_amount = 75 and deposit_paid_at is not null from test.job));
select test.ok('hearing twice changes nothing', (select public.book_quote_acceptance(id) = 'already' from public.quote_acceptances where status = 'booked'));
select test.ok('and it cannot be accepted again', test.accept(test.newest(), 'ana') ? 'error');
select test.login('plumber');
select test.ok('now the phone number shows', exists (select 1 from public.service_request_contacts where request_id = 'e0000000-0000-0000-0000-000000000003'));
select test.refused('extra work has no deposit', test.quote('business', 400, 50, 3));

select test.login('ana');
select test.ok('she can read exactly what she agreed to', (select wording = 'The exact words' and boxes_ticked = '{"Box one","Box two"}' from public.quote_acceptances where status = 'booked'));
update public.quote_acceptances set wording = 'Something else';
select test.ok('but not change it', not exists (select 1 from public.quote_acceptances where wording <> 'The exact words'));
select test.login('painter');
select test.ok('another business cannot read it', not exists (select 1 from public.quote_acceptances));
