-- What only RockServ may decide about a business.
select test.login('waiting');
update public.businesses set is_approved = true, application_status = 'approved', phone = '20009999' where id = test.who('waiting');
select test.ok('a business cannot approve itself', (select not is_approved and application_status = 'pending' from public.businesses where id = test.who('waiting')));
select test.ok('but can still change its phone number', (select phone = '20009999' from public.businesses where id = test.who('waiting')));

select test.login('admin');
update public.businesses set is_approved = true, application_status = 'approved', business_status = 'active' where id = test.who('waiting');
select test.ok('an admin can approve it', (select is_approved and application_status = 'approved' from public.businesses where id = test.who('waiting')));
update public.businesses set business_status = 'suspended' where id = test.who('painter');

select test.login('painter');
update public.businesses set business_status = 'active' where id = test.who('painter');
select test.ok('a suspended business cannot lift it', (select business_status = 'suspended' from public.businesses where id = test.who('painter')));

select test.server();
update public.businesses set stripe_account_id = 'acct_real', stripe_charges_enabled = true where id = test.who('plumber');
select test.ok('the server can connect Stripe', (select stripe_account_id = 'acct_real' and stripe_charges_enabled from public.businesses where id = test.who('plumber')));

select test.login('plumber');
update public.businesses set stripe_account_id = 'acct_someone_else', stripe_payouts_enabled = true, employee_seats = 50 where id = test.who('plumber');
select test.ok('a business cannot point payouts at another account', (select stripe_account_id = 'acct_real' and not stripe_payouts_enabled from public.businesses where id = test.who('plumber')));
select test.ok('or give itself staff seats', (select employee_seats = 0 from public.businesses where id = test.who('plumber')));
update public.business_listings set display_priority = 999, tagline = 'Quick' where business_id = test.who('plumber');
select test.ok('or put itself top of the search', (select bool_and(display_priority = 0 and tagline = 'Quick') from public.business_listings where business_id = test.who('plumber')));

select test.login('admin');
update public.business_listings set display_priority = 5 where business_id = test.who('plumber');
select test.ok('an admin can', (select bool_and(display_priority = 5) from public.business_listings where business_id = test.who('plumber')));

-- Signing up: a new business starts with nothing granted, whatever it asks for.
select test.login('ben');
insert into public.businesses (id, name, email, phone, is_approved, application_status, employee_seats) values (test.who('ben'), 'Ben Builds', 'ben@test', '20000009', true, 'approved', 9);
select test.ok('a new business can sign up, and waits for approval', (select not is_approved and application_status = 'pending' and employee_seats = 0 from public.businesses where id = test.who('ben')));

-- Reviewing proposals and access requests is RockServ's call, not the business's.
select test.login('plumber');
insert into public.proposed_categories (slug, name, proposed_by, status, reviewed_at) values ('roof-tiling', 'Roof tiling', test.who('plumber'), 'approved', now());
select test.ok('a business cannot approve its own category proposal', (select status = 'pending' and reviewed_at is null from public.proposed_categories where slug = 'roof-tiling'));
insert into public.employee_access_requests (business_id, note, status, seats_approved, admin_note, reviewed_at) values (test.who('plumber'), 'Need staff', 'approved', 50, 'ok', now());
select test.ok('or approve its own request for staff seats', (select status = 'pending' and seats_approved is null and admin_note = '' and reviewed_at is null from public.employee_access_requests where business_id = test.who('plumber')));

select test.login('admin');
update public.employee_access_requests set status = 'approved', seats_approved = 3 where business_id = test.who('plumber');
select test.ok('an admin can approve a request', (select status = 'approved' and seats_approved = 3 from public.employee_access_requests where business_id = test.who('plumber')));
