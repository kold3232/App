-- test.login('ana')           act as that person, with the app's own rights
-- test.server()               act as the server, which skips the row rules
-- test.ok('what', true)       fail the run unless it is true
-- test.refused('what', sql)   fail the run if that person CAN do it
create schema test;

create function test.who(name text) returns uuid language sql immutable as $$
  select case name
    when 'ana' then 'a0000000-0000-0000-0000-000000000001'
    when 'ben' then 'a0000000-0000-0000-0000-000000000002'
    when 'plumber' then 'b0000000-0000-0000-0000-000000000001'
    when 'painter' then 'b0000000-0000-0000-0000-000000000002'
    when 'waiting' then 'b0000000-0000-0000-0000-000000000003'
    when 'admin' then 'c0000000-0000-0000-0000-000000000001'
  end::uuid $$;

create function test.login(name text) returns void language plpgsql as $$
begin
  if test.who(name) is null then raise exception 'No test person called %', name; end if;
  perform set_config('request.jwt.claim.sub', test.who(name)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function test.server() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', 'service_role', true);
end $$;

create function test.ok(what text, passed boolean) returns void language plpgsql as $$
begin
  if passed is not true then raise exception 'FAILED: %', what; end if;
  raise notice 'ok  %', what;
end $$;

create function test.refused(what text, attempt text) returns void language plpgsql as $$
declare touched bigint;
begin
  begin
    execute attempt;
    get diagnostics touched = row_count;
  exception
    when undefined_table or undefined_column or undefined_function or syntax_error then raise;
    when others then
      raise notice 'ok  %  (refused: %)', what, sqlerrm;
      return;
  end;
  if touched > 0 then raise exception 'FAILED: %, but it was allowed', what; end if;
  raise notice 'ok  %', what;
end $$;

-- What the app and Stripe do between them when a customer accepts a quote.
create function test.pay_quote(job uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  q uuid := (select id from public.chat_messages where request_id = job and kind = 'quote' order by created_at desc, amount desc limit 1);
  charge jsonb := public.quote_to_pay(job, q);
  intent text := 'pi_' || gen_random_uuid();
begin
  if charge ? 'problem' then raise exception '%', charge ->> 'problem'; end if;
  insert into public.job_payments (request_id, kind, amount, commission, stripe_payment_intent_id, quote_id)
    values (job, charge ->> 'kind', (charge ->> 'amount')::numeric, round((charge ->> 'amount')::numeric * 0.1, 2), intent, q);
  return public.settle_job_payment(intent);
end $$;

grant usage on schema test to anon, authenticated, service_role;
grant execute on all functions in schema test to anon, authenticated, service_role;
