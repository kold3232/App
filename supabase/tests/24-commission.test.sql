-- Commission: the launch date, the free month, founders, and rates that stay
-- as they were when the customer accepted.
create function test.at(day text) returns timestamptz language sql as $$ select day::timestamp at time zone 'Europe/Gibraltar' $$;
-- What a £1,500 job costs, asked for on this day.
create function test.fee(day text, listing text default 'd0000000-0000-0000-0000-000000000001') returns numeric language sql as $$
  select public.commission_for(listing::uuid, 1500, test.at(day)) $$;
create function test.job(day text) returns uuid language sql as $$
  insert into public.service_requests (listing_id, customer_id, company_name, category_name, type, customer_display_name, area, job_details, status, created_at)
  values ('d0000000-0000-0000-0000-000000000001', test.who('ana'), 'T', 'P', 'quote', 'A', 'TC', 'x', 'pending', test.at(day)) returning id $$;
create function test.finish(job uuid, came_to numeric) returns numeric language sql as $$
  update public.service_requests set status = 'completed', job_value = came_to where id = job returning commission $$;

select test.server();
select test.ok('before the launch date is set, nobody pays', test.fee('2026-12-01') = 0 and test.fee('2030-01-01') = 0);

select test.login('plumber');
update public.app_settings set launch_date = '2026-01-01';
update public.businesses set founder_since = now(), approved_at = '2020-01-01', commission_plan_until = '2040-01-01' where id = test.who('plumber');
select test.ok('a business cannot launch the app or make itself a founder', (select launch_date is null from public.app_settings)
  and (select founder_since is null and approved_at > '2020-02-01' and commission_plan_until is null from public.businesses where id = test.who('plumber')));
select test.refused('or change its own plan', $$select public.set_commission_plan(test.who('plumber'), 'founder')$$);

select test.server();
update public.businesses set approved_at = test.at('2026-12-20 14:00');
select test.login('admin');
update public.app_settings set launch_date = '2027-01-15';
select test.server();
select test.ok('launched 15 January: free until 15 February, then 10% and 5%',
  test.fee('2026-12-28') = 0 and test.fee('2027-01-20') = 0 and test.fee('2027-02-14 23:59') = 0 and test.fee('2027-02-15') = 125);
update public.businesses set approved_at = test.at('2027-03-31 09:00') where id = test.who('plumber');
select test.ok('approved later: a month from then', test.fee('2027-04-30 08:59') = 0 and test.fee('2027-04-30 09:00') = 125);
update public.businesses set approved_at = test.at('2026-12-20 14:00') where id = test.who('plumber');

-- The table in step 4, standard and founder
select test.ok('standard: £100, £480, £1,500, £1,200 and £3,000', (select array_agg(public.commission_for('d0000000-0000-0000-0000-000000000001', v, test.at('2027-06-01')) order by n) = '{10,48,125,110,200}'
  from unnest('{100,480,1500,1200,3000}'::numeric[]) with ordinality x(v, n)));
select test.login('admin');
select public.set_commission_plan(test.who('plumber'), 'founder');
select test.server();
select test.ok('founder: the same jobs', (select array_agg(public.commission_for('d0000000-0000-0000-0000-000000000001', v, test.at('2027-06-01')) order by n) = '{8,38.40,100,88,160}'
  from unnest('{100,480,1500,1200,3000}'::numeric[]) with ordinality x(v, n)));
select test.ok('a founder has the free month too, then 12 months, then standard',
  test.fee('2027-02-14') = 0 and test.fee('2027-02-15') = 100 and test.fee('2028-02-14 23:59') = 100 and test.fee('2028-02-15') = 125);
select test.ok('nobody else is a founder', test.fee('2027-06-01', 'd0000000-0000-0000-0000-000000000002') = 125);
select test.login('plumber');
select test.ok('the business can see its plan', (select p ->> 'founder' = 'true' and p ->> 'rate_high' = '0.04' and (p ->> 'plan_until')::timestamptz = test.at('2028-02-15') and p ->> 'founders' is null from public.commission_plan() p));

-- 20 places
select test.server();
reset role;
insert into auth.users (id, email) select ('c0000000-0000-0000-0000-0000000000' || n)::uuid, n || '@test' from generate_series(10, 28) n;
insert into public.businesses (id, name, email, phone, founder_since) select ('c0000000-0000-0000-0000-0000000000' || n)::uuid, 'B' || n, n || '@test', '2', now() from generate_series(10, 28) n;
select test.login('admin');
select test.ok('the admin sees 20 of 20 are gone', public.commission_plan(test.who('plumber')) ->> 'founders' = '20');
select test.refused('there is no 21st founder', $$select public.set_commission_plan(test.who('painter'), 'founder')$$);
select public.set_commission_plan(test.who('plumber'), 'founder');
select public.set_commission_plan(test.who('plumber'), 'custom', 0.06, 0.03, '2027-07-01');
select test.server();
select test.ok('custom rates save both, and the day they end', test.fee('2027-06-30') = 75 and test.fee('2027-07-01') = 125);
select test.login('admin');
select test.refused('a custom plan needs both rates', $$select public.set_commission_plan(test.who('plumber'), 'custom', 0.06)$$);
select public.set_commission_plan(test.who('plumber'), 'standard');
select test.server();
select test.ok('back to standard', test.fee('2027-06-01') = 125);

-- The day it was asked for decides, however late it is finished
do $$ declare j uuid := test.job('2027-02-10'); begin
  update public.service_requests set status = 'accepted', quoted_amount = 1500, quote_accepted = true where id = j;
  perform test.ok('asked for in the free month: free when finished', test.finish(j, 1500) = 0);
  update public.service_requests set commission = 150 where id = j;
  perform test.ok('and it never shows as owed', not exists (select 1 from public.commission_owed_items(test.who('plumber')) i where i.request_id = j));
end $$;

-- Changing the rate leaves accepted jobs alone, whichever way it was accepted
reset role;
create function test.accept(job uuid, amount numeric, extra boolean default false) returns void language plpgsql as $$
declare q uuid;
begin
  insert into public.chat_messages (request_id, sender, kind, amount, text) values (job, 'business', 'quote', amount, case when extra then 'More' end) returning id into q;
  perform public.record_quote_acceptance(q, test.who('ana'), 'x', '{a}');
end $$;
select test.server();
do $$ declare old_job uuid := test.job('2027-03-01'); new_job uuid := test.job('2027-03-01'); begin
  perform test.accept(old_job, 1500);
  update public.businesses set commission_rate = 0.5, commission_rate_high = 0.5 where id = test.who('plumber');
  perform test.accept(new_job, 1500);
  perform test.ok('a job under way keeps its rate', public.commission_for_job(old_job, 1500) = 125 and (select commission = 125 from public.job_money(array[old_job])));
  perform test.ok('a later one gets the new rate', public.commission_for_job(new_job, 1500) = 750);
  perform test.accept(old_job, 500, true);
  perform test.ok('extra work goes on the rate the job started with', public.commission_for_job(old_job, 2000) = 150);
  update public.app_settings set launch_date = '2027-12-01';
  perform test.ok('and so does the final price', test.finish(old_job, 1800) = 140);
end $$;
select test.login('ana');
select test.ok('the customer cannot see the rates', not exists (select 1 from public.job_commission_rates));
select test.login('plumber');
select test.refused('nor the business change them', $$insert into public.job_commission_rates values ('e0000000-0000-0000-0000-000000000003', 0, 0, 0, true)$$);
