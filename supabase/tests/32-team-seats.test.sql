-- Team seats: founders get 2 free, everyone else pays for each one.
create function test.add(who text, n int) returns void language sql as $$
  insert into public.business_employees (business_id, name, invite_code) values (test.who(who), 'Staff ' || n, who || n) $$;
create function test.seats(who text) returns text language sql as $$
  select (s ->> 'free') || ' free, ' || (s ->> 'paid') || ' paid, ' || (s ->> 'used') || ' used' from public.team_seats(test.who(who)) s $$;

select test.login('plumber');
select test.ok('a normal business has no seats', test.seats('plumber') = '0 free, 0 paid, 0 used');
select test.refused('so it cannot add staff', $$select test.add('plumber', 1)$$);
select test.refused('or give itself paid seats', $$select public.set_paid_seats(test.who('plumber'), 5)$$);
select test.refused('or look at another business''s seats', $$select public.team_seats(test.who('painter'))$$);
update public.businesses set founder_since = now(), employee_seats = 9 where id = test.who('plumber');
select test.ok('or make itself a founder for the free ones', test.seats('plumber') = '0 free, 0 paid, 0 used');

select test.login('admin');
select public.set_paid_seats(test.who('plumber'), 1);
select test.ok('an admin adds a paid seat', test.seats('plumber') = '0 free, 1 paid, 0 used');
select test.refused('but not a silly number', $$select public.set_paid_seats(test.who('plumber'), -1)$$);
select public.set_commission_plan(test.who('plumber'), 'founder');
select public.set_commission_plan(test.who('plumber'), 'founder');
select test.ok('becoming a founder adds 2 free, once, and keeps the paid one', test.seats('plumber') = '2 free, 1 paid, 0 used');
select public.set_paid_seats(test.who('plumber'), 0);
update public.businesses set employee_seats = 1 where id = test.who('plumber');
select test.ok('a founder never drops below 2, even from the older app', test.seats('plumber') = '2 free, 0 paid, 0 used');
select test.ok('nobody else gets any', test.seats('painter') = '0 free, 0 paid, 0 used');

select test.login('plumber');
select test.add('plumber', 1);
select test.add('plumber', 2);
select test.refused('a founder cannot add a third for free', $$select test.add('plumber', 3)$$);
update public.business_employees set status = 'disabled' where invite_code = 'plumber1';
select test.add('plumber', 3);
select test.refused('or turn a disabled person back on past the limit', $$update public.business_employees set status = 'active' where invite_code = 'plumber1'$$);
update public.business_employees set status = 'disabled' where invite_code = 'plumber2';
update public.business_employees set status = 'active' where invite_code = 'plumber1';
select test.ok('swapping people within the limit is fine', test.seats('plumber') = '2 free, 0 paid, 2 used');

select test.login('ben');
select test.ok('an invited person can still join', public.redeem_employee_invite('plumber3') is not null);
select test.ok('a customer can see which listings are founders, and only that', (select array_agg(f) = '{d0000000-0000-0000-0000-000000000001}' from public.founder_listings() f));

select test.login('admin');
select public.set_commission_plan(test.who('plumber'), 'standard');
select test.ok('no longer a founder: the free seats go, nobody is removed', test.seats('plumber') = '0 free, 0 paid, 2 used');
select test.ok('and the badge goes', (select count(*) = 0 from public.founder_listings()));
select test.login('plumber');
select test.refused('and nobody new can be added', $$select test.add('plumber', 4)$$);
