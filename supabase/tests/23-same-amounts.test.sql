-- The customer, the business and RockServ see the same job the same way.
create function test.money(who text) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform test.login(who);
  select to_jsonb(m) - 'request_id' into answer from public.job_money(array['e0000000-0000-0000-0000-000000000003'::uuid]) m;
  return answer;
end $$;
create function test.shared(j jsonb) returns jsonb language sql as $$ select j - 'commission' - 'business_received' - 'business_due' $$;
create function test.agree(what text, price numeric, paid numeric, refunded numeric, due numeric, fee numeric, got numeric, coming numeric) returns void language plpgsql as $$
declare a jsonb := test.money('ana'); b jsonb := test.money('plumber'); c jsonb := test.money('admin');
begin
  if test.shared(a) <> test.shared(b) or b <> c then raise exception 'FAILED: %: they differ: % / % / %', what, a, b, c; end if;
  if (a ->> 'commission') is not null then raise exception 'FAILED: a customer can see the commission'; end if;
  if (b ->> 'price')::numeric is distinct from price or (b ->> 'paid')::numeric <> paid or (b ->> 'refunded')::numeric <> refunded or (b ->> 'left_to_pay')::numeric <> due
     or (b ->> 'commission')::numeric <> fee or (b ->> 'business_received')::numeric <> got or (b ->> 'business_due')::numeric <> coming then
    raise exception 'FAILED: %: %', what, b;
  end if;
  raise notice 'ok  %', what;
  perform test.server();
end $$;

select test.server();
update public.app_settings set launch_date = '2020-01-01';
update public.businesses set approved_at = '2020-01-01';
update public.service_requests set status = 'accepted', quoted_amount = 1500, quote_accepted = true, deposit_amount = 375, deposit_paid_at = now() where id = 'e0000000-0000-0000-0000-000000000003';
insert into public.job_payments (request_id, kind, amount, commission, status, stripe_payment_intent_id) values ('e0000000-0000-0000-0000-000000000003', 'deposit', 375, 31.25, 'paid', 'pi_d');
select test.agree('deposit paid', 1500, 375, 0, 1125, 125, 343.75, 1031.25);
update public.service_requests set status = 'completed', job_value = 1200 where id = 'e0000000-0000-0000-0000-000000000003';
select test.agree('finished for less', 1200, 375, 0, 825, 110, 343.75, 746.25);
insert into public.job_payments (request_id, kind, amount, commission, status, stripe_payment_intent_id) values ('e0000000-0000-0000-0000-000000000003', 'final', 825, 78.75, 'paid', 'pi_f');
select test.agree('paid in full', 1200, 1200, 0, 0, 110, 1090, 0);
update public.job_payments set refunded_amount = 100, commission_refunded = 9.55, business_refunded = 90.45 where stripe_payment_intent_id = 'pi_f';
select test.agree('£100 of it refunded', 1200, 1200, 100, 0, 100.45, 999.55, 0);
update public.job_payments set status = 'refunded' where stripe_payment_intent_id = 'pi_f';
select test.agree('the final payment refunded: nothing is asked for again', 1200, 1200, 825, 0, 31.25, 343.75, 0);
select test.login('ben');
select test.ok('nobody else sees any of it', not exists (select 1 from public.job_money(array['e0000000-0000-0000-0000-000000000003'::uuid])));
