-- Nothing a business writes reaches customers until RockServ has approved it.
select test.login('ana');
select test.ok('listings from before approval existed are still there', exists (select 1 from public.business_listings where name = 'Test Plumbing'));

select test.login('plumber');
insert into public.business_listings (id, business_id, name, category_ids, listing_status)
  values ('d0000000-0000-0000-0000-000000000009', 'b0000000-0000-0000-0000-000000000001', 'Brand New', '{plumbers}', 'approved');
select test.ok('a new listing waits, even if the business says it is approved', (select listing_status = 'pending' from public.business_listings where name = 'Brand New'));
update public.business_listings set listing_status = 'approved' where name = 'Brand New';
select test.ok('and the business cannot approve it afterwards', (select listing_status = 'pending' from public.business_listings where name = 'Brand New'));

select test.login('ana');
select test.ok('customers do not see it while it waits', not exists (select 1 from public.business_listings where name = 'Brand New'));

select test.login('admin');
update public.business_listings set listing_status = 'rejected', listing_rejection_reason = 'Add a phone number' where name = 'Brand New';
select test.login('plumber');
select test.ok('the business is told why it was turned down', (select listing_rejection_reason = 'Add a phone number' from public.business_listings where name = 'Brand New'));
update public.business_listings set phone = '20000001' where name = 'Brand New';
select test.ok('fixing it sends it back for another look', (select listing_status = 'pending' from public.business_listings where name = 'Brand New'));

select test.login('admin');
update public.business_listings set listing_status = 'approved', listing_rejection_reason = '' where name = 'Brand New';
select test.login('ana');
select test.ok('customers see it once it is approved', exists (select 1 from public.business_listings where name = 'Brand New'));
select test.login('plumber');
update public.business_listings set tagline = 'Fast' where name = 'Brand New';
select test.ok('editing an approved listing keeps it up', (select listing_status = 'approved' from public.business_listings where name = 'Brand New'));

select test.login('admin');
insert into public.business_listings (business_id, name, category_ids, listing_status) values ('b0000000-0000-0000-0000-000000000002', 'Built By RockServ', '{painters}', 'approved');
select test.login('ana');
select test.ok('a listing an admin builds goes straight up', exists (select 1 from public.business_listings where name = 'Built By RockServ'));
select test.refused('a customer cannot make a listing for a business', $$insert into public.business_listings (business_id, name, category_ids) values ('b0000000-0000-0000-0000-000000000002', 'Fake', '{painters}')$$);
