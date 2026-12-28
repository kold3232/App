-- Rules the web app needs. It shares this database from another repository.
select test.login('admin');
update public.business_listings set listing_status = 'paused' where id = 'd0000000-0000-0000-0000-000000000001';
select test.login('ana');
select test.ok('customers do not see a paused listing', not exists (select 1 from public.business_listings where id = 'd0000000-0000-0000-0000-000000000001'));
select test.login('plumber');
update public.business_listings set listing_status = 'approved', tagline = 'Fast' where id = 'd0000000-0000-0000-0000-000000000001';
select test.ok('a business can edit a paused listing but not unpause it', (select listing_status = 'paused' and tagline = 'Fast' from public.business_listings where id = 'd0000000-0000-0000-0000-000000000001'));
select test.login('admin');
update public.business_listings set listing_status = 'approved' where id = 'd0000000-0000-0000-0000-000000000001';
select test.login('ana');
select test.ok('an admin can', exists (select 1 from public.business_listings where id = 'd0000000-0000-0000-0000-000000000001'));

select test.server();
update public.businesses set commission_due_since = '2026-12-01', paused_reason = 'commission' where id = test.who('plumber');
select test.login('plumber');
update public.businesses set vetting_waived = true, commission_due_since = null, paused_reason = null, phone = '20001111' where id = test.who('plumber');
select test.ok('a business cannot skip its own checks or clear what it owes', (select not vetting_waived and commission_due_since is not null and paused_reason = 'commission' and phone = '20001111' from public.businesses where id = test.who('plumber')));
select test.login('admin');
update public.businesses set vetting_waived = true where id = test.who('plumber');
select test.ok('an admin can waive them', (select vetting_waived from public.businesses where id = test.who('plumber')));
