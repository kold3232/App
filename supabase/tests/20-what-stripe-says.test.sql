-- Refunds, disputes and the alerts they raise.
select test.server();
insert into public.job_payments (request_id, kind, amount, status, stripe_payment_intent_id) values ('e0000000-0000-0000-0000-000000000002', 'final', 100, 'paid', 'pi_a');
update public.job_payments set refunded_amount = 1 where stripe_payment_intent_id = 'pi_a';
select test.ok('a part refund leaves it paid', (select status = 'paid' and refunded_amount = 1 from public.job_payments where stripe_payment_intent_id = 'pi_a'));
select test.refused('no more can go back than was paid', $$update public.job_payments set refunded_amount = 100.01 where stripe_payment_intent_id = 'pi_a'$$);
update public.job_payments set status = 'refunded' where stripe_payment_intent_id = 'pi_a';
select test.ok('refunded means all of it', (select refunded_amount = 100 from public.job_payments where stripe_payment_intent_id = 'pi_a'));
insert into public.admin_alerts (key, title, body) values ('dispute:1', 'Card dispute', 'x');
select test.refused('the same problem is only raised once', $$insert into public.admin_alerts (key, title, body) values ('dispute:1', 'Card dispute', 'x')$$);

select test.login('plumber');
select test.ok('a business does not see the team''s alerts', not exists (select 1 from public.admin_alerts));
select test.refused('or raise one', $$insert into public.admin_alerts (key, title, body) values ('x', 'x', 'x')$$);
update public.job_payments set refunded_amount = 0 where stripe_payment_intent_id = 'pi_a';
select test.ok('or change what was refunded', (select refunded_amount = 100 from public.job_payments where stripe_payment_intent_id = 'pi_a'));
select test.login('admin');
update public.admin_alerts set resolved_at = now() where key = 'dispute:1';
select test.ok('an admin sees it and can close it', (select resolved_at is not null from public.admin_alerts where key = 'dispute:1'));
