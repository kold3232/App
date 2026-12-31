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

grant usage on schema test to anon, authenticated, service_role;
grant execute on all functions in schema test to anon, authenticated, service_role;

-- The two working businesses have said who they are, so they can quote.
insert into public.business_legal_details (business_id, legal_name, address, phone, email) values
  ('b0000000-0000-0000-0000-000000000001', 'Test Plumbing Ltd', '1 Main Street, Gibraltar', '20000001', 'plumber@test'),
  ('b0000000-0000-0000-0000-000000000002', 'Pat Painter', '2 Main Street, Gibraltar', '20000002', 'painter@test');

-- test.visitor()              act as somebody who has not signed in
create function test.visitor() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', 'anon', true);
end $$;
grant execute on function test.visitor() to anon, authenticated, service_role;
