-- What a business is charged, and how RockServ reaches it, is its own business.
insert into public.business_gallery_images (listing_id, image_url, storage_path) values ('d0000000-0000-0000-0000-000000000001', 'x', 'x');
create function test.sees(listings int, rows int) returns boolean language sql as $$
  select (select count(*) from public.business_listings) = listings and (select count(*) from public.businesses) = rows $$;
grant execute on all functions in schema test to anon, authenticated, service_role;

select test.login('ana');
select test.ok('a customer sees the listings but no business''s details', test.sees(2, 0));
select test.ok('and the photos', (select count(*) = 1 from public.business_gallery_images));
select test.ok('and which businesses are open', (select count(*) = 2 from public.open_business_ids()));
select test.login('painter');
select test.ok('a business sees its own details and nobody else''s', test.sees(2, 1) and (select id = test.who('painter') from public.businesses));
select test.login('admin');
select test.ok('an admin sees them all', (select count(*) > 2 from public.businesses));
select set_config('request.jwt.claim.sub', '', true), set_config('role', 'anon', true);
select test.ok('a visitor sees the listings and photos', (select count(*) = 2 from public.business_listings) and (select count(*) = 1 from public.business_gallery_images));
select test.ok('and an app from before this can still tell which are open', (select count(*) = 2 from (select id, is_approved, business_status from public.businesses) b));
select test.refused('but nothing else about them', $$select email from public.businesses$$);

select test.server();
update public.businesses set business_status = 'suspended' where id = test.who('plumber');
select test.login('ana');
select test.ok('a suspended business''s listing and photos are gone', test.sees(1, 0) and not exists (select 1 from public.business_gallery_images));
