-- Accepting a quote and paying for it are one step. e...3 is Ana's open job.
create function test.job() returns public.service_requests language sql security definer as
  $$ select * from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003' $$;
grant execute on function test.job() to public;

-- Who can write a quote
select test.login('ana');
select test.refused('a customer cannot write their own quote', $$insert into public.chat_messages (request_id, sender, kind, amount) values ('e0000000-0000-0000-0000-000000000003', 'business', 'quote', 0.30)$$);
select test.refused('under either name', $$insert into public.chat_messages (request_id, sender, kind, amount) values ('e0000000-0000-0000-0000-000000000003', 'customer', 'quote', 0.30)$$);
select test.login('plumber');
select test.refused('a business cannot speak as the customer', $$insert into public.chat_messages (request_id, sender, kind, text) values ('e0000000-0000-0000-0000-000000000003', 'customer', 'text', 'I agree')$$);
select test.refused('a quote too small for Stripe is refused', $$insert into public.chat_messages (request_id, sender, kind, amount) values ('e0000000-0000-0000-0000-000000000003', 'business', 'quote', 0.10)$$);
insert into public.chat_messages (request_id, sender, kind, amount) values ('e0000000-0000-0000-0000-000000000003', 'business', 'quote', 200);
update public.chat_messages set amount = 9999 where request_id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('a quote cannot be changed once it is sent', (select amount = 200 from public.chat_messages where request_id = 'e0000000-0000-0000-0000-000000000003' and kind = 'quote'));

-- Before the money
update public.service_requests set status = 'accepted' where id = 'e0000000-0000-0000-0000-000000000003';
select test.refused('a job cannot be booked in before it is paid', $$update public.service_requests set scheduled_for = now() + interval '1 day' where id = 'e0000000-0000-0000-0000-000000000003'$$);
select test.refused('or finished', $$update public.service_requests set status = 'completed', job_value = 200 where id = 'e0000000-0000-0000-0000-000000000003'$$);
update public.service_requests set quote_accepted = true, paid_amount = 200, type = 'instant' where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('a business cannot say it was accepted, paid, or an instant booking', (select not quote_accepted and paid_amount is null and type = 'quote' from test.job()));
select test.ok('and cannot see the phone number', not exists (select 1 from public.service_request_contacts where request_id = 'e0000000-0000-0000-0000-000000000003'));
select test.login('ana');
select test.refused('a customer cannot accept without paying', $$update public.service_requests set quoted_amount = 200, quote_accepted = true where id = 'e0000000-0000-0000-0000-000000000003'$$);
select test.refused('or tell the database Stripe was paid', $$select public.settle_job_payment('pi_x')$$);

-- Paying
select test.server();
insert into public.job_payments (id, request_id, kind, amount, commission, stripe_payment_intent_id, quote_id)
  select 'aa000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000003', c ->> 'kind', (c ->> 'amount')::numeric, 20, 'pi_first', q.id
    from public.chat_messages q, public.quote_to_pay(q.request_id, q.id) c where q.request_id = 'e0000000-0000-0000-0000-000000000003' and q.kind = 'quote';
select test.ok('the price is the one on the quote', (select amount = 200 and kind = 'final' from public.job_payments where stripe_payment_intent_id = 'pi_first'));
select test.ok('starting to pay does not accept it', (select not quote_accepted from test.job()));
select test.ok('Stripe saying so does', public.settle_job_payment('pi_first') ->> 'outcome' = 'paid' and (select quote_accepted and paid_amount = 200 and quoted_amount = 200 and status = 'accepted' from test.job()));
select test.ok('hearing it twice changes nothing', public.settle_job_payment('pi_first') ->> 'outcome' = 'already');
select test.ok('a charge nobody knows is given back', public.settle_job_payment('pi_unknown') ->> 'outcome' = 'missing');
insert into public.job_payments (request_id, kind, amount, stripe_payment_intent_id, quote_id) select request_id, 'final', 200, 'pi_second', quote_id from public.job_payments where stripe_payment_intent_id = 'pi_first';
select test.ok('paying the same quote twice is given back', public.settle_job_payment('pi_second') ->> 'outcome' = 'duplicate');
select public.record_job_refund(id) from public.job_payments where stripe_payment_intent_id = 'pi_second';
select test.ok('and the job stays paid', (select paid_amount = 200 and quote_accepted from test.job()));

-- After the money
select test.login('plumber');
select test.ok('now the business sees the phone number', exists (select 1 from public.service_request_contacts where request_id = 'e0000000-0000-0000-0000-000000000003'));
update public.service_requests set scheduled_for = now() + interval '1 day' where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('and can book it in', (select scheduled_for is not null from test.job()));
select test.refused('but not drop the job and keep the money', $$update public.service_requests set status = 'declined' where id = 'e0000000-0000-0000-0000-000000000003'$$);
select test.refused('or finish it for more than was paid', $$update public.service_requests set status = 'completed', job_value = 201 where id = 'e0000000-0000-0000-0000-000000000003'$$);

-- Extra work. Everything here is one transaction, where the clock stands still.
select test.server();
update public.service_requests set quote_accepted_at = now() - interval '1 hour' where id = 'e0000000-0000-0000-0000-000000000003';
update public.chat_messages set created_at = now() - interval '2 hours' where request_id = 'e0000000-0000-0000-0000-000000000003';
select test.login('plumber');
insert into public.chat_messages (request_id, sender, kind, amount) values ('e0000000-0000-0000-0000-000000000003', 'business', 'quote', 50);
select test.server();
select test.ok('a new quote is extra work', (select public.quote_to_pay(request_id, id) ->> 'kind' = 'extra' from public.chat_messages where amount = 50));
select test.ok('the old one cannot be paid again', (select public.quote_to_pay(request_id, id) ? 'problem' from public.chat_messages where amount = 200));
select test.ok('paying it adds to the job', test.pay_quote('e0000000-0000-0000-0000-000000000003') ->> 'outcome' = 'paid' and (select paid_amount = 250 from test.job()));
select test.login('plumber');
update public.service_requests set status = 'completed', job_value = 100, commission = 0 where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('the job finishes at what was paid, commission included', (select status = 'completed' and job_value = 250 and commission = 25 and commission_paid from test.job()));
update public.service_requests set job_value = 9999, commission = 0 where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('and stays there', (select job_value = 250 and commission = 25 from test.job()));
select test.refused('a finished job cannot be quoted for', $$insert into public.chat_messages (request_id, sender, kind, amount) values ('e0000000-0000-0000-0000-000000000003', 'business', 'quote', 10)$$);

-- Changing our minds, on a fresh job
select test.login('ben');
insert into public.service_requests (id, listing_id, customer_id, company_name, category_name, type, customer_display_name, area, job_details, status, scheduled_for)
  values ('f0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', test.who('ben'), 'Test Plumbing', 'Plumbers', 'quote', 'Ben T.', 'Town Centre', 'Tap', 'accepted', now() + interval '1 day');
select test.ok('a customer cannot send a job already booked in', (select status = 'pending' and scheduled_for is null from public.service_requests where id = 'f0000000-0000-0000-0000-000000000002'));
select test.login('plumber');
insert into public.chat_messages (request_id, sender, kind, amount) values ('f0000000-0000-0000-0000-000000000002', 'business', 'quote', 80);
select test.server();
select test.pay_quote('f0000000-0000-0000-0000-000000000002');
select test.ok('paying a quote takes the job on', (select status = 'accepted' and paid_amount = 80 from public.service_requests where id = 'f0000000-0000-0000-0000-000000000002'));
select public.record_job_refund(id) from public.job_payments where request_id = 'f0000000-0000-0000-0000-000000000002';
select test.ok('a refund before it is done undoes that', (select not quote_accepted and paid_amount is null from public.service_requests where id = 'f0000000-0000-0000-0000-000000000002'));
insert into public.job_payments (request_id, kind, amount, stripe_payment_intent_id, quote_id)
  select request_id, 'final', 80, 'pi_late', id from public.chat_messages where request_id = 'f0000000-0000-0000-0000-000000000002' and kind = 'quote';
update public.service_requests set status = 'declined' where id = 'f0000000-0000-0000-0000-000000000002';
select test.ok('paying as the business declines is given back', public.settle_job_payment('pi_late') ->> 'outcome' = 'off');
select test.ok('and does not bring the job back', (select status = 'declined' and not quote_accepted from public.service_requests where id = 'f0000000-0000-0000-0000-000000000002'));
