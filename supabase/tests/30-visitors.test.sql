-- What somebody can see without signing in.
create unique index on storage.objects (bucket_id, name);
insert into storage.objects (bucket_id, name) values
  ('business-media', 'a0000000-0000-0000-0000-000000000001/chat/e0000000-0000-0000-0000-000000000003/1.jpg'),
  ('business-media', 'b0000000-0000-0000-0000-000000000001/d0000000-0000-0000-0000-000000000001/cover.jpg');

select test.visitor();
select test.ok('a visitor cannot list the photo store', not exists (select 1 from storage.objects));
select test.ok('a visitor can browse', exists (select id, business_id, name, phone, category_ids, tagline, description, price_range, services, available_now, live_booking_enabled, booking_days, booking_start_minute, booking_end_minute, booking_slot_minutes, cover_photo_url, display_priority from public.business_listings where closed_at is null));
select test.ok('the older app still finds which businesses are open', (select count(*) = 2 from (select id, is_approved, business_status from public.businesses) b));
select test.ok('so does the new one', (select count(*) = 2 from public.open_business_ids()));
select test.ok('gallery photos can be looked up', (select count(*) >= 0 from public.business_gallery_images));
select test.refused('but not see an email', $$select email from public.businesses$$);
select test.refused('or a phone number', $$select phone from public.businesses$$);
select test.refused('or a Stripe account', $$select stripe_account_id from public.businesses$$);
select test.refused('or a commission rate', $$select commission_rate from public.businesses$$);
select test.refused('or a note about a refusal', $$select rejection_reason from public.businesses$$);
select test.refused('or everything at once', $$select * from public.businesses$$);
select test.refused('or the commission on a listing', $$select commission_rate from public.business_listings$$);
select test.refused('or the list of listing phones', $$select * from public.listing_phones()$$);

select test.login('ben');
select test.ok('a customer cannot list other people''s photos', not exists (select 1 from storage.objects));
select test.ok('or get listing phones', not exists (select 1 from public.listing_phones()));

select test.login('plumber');
select test.ok('a business sees only its own files', (select count(*) = 1 from storage.objects));
insert into storage.objects (bucket_id, name) values ('business-media', 'b0000000-0000-0000-0000-000000000001/d0000000-0000-0000-0000-000000000001/cover.jpg')
  on conflict (bucket_id, name) do update set created_at = now();
select test.ok('and can replace its cover photo', true);
select test.ok('it still sees its own account', (select email = 'plumber@test' and stripe_account_id is null from public.businesses where id = test.who('plumber')));
select test.ok('and its own listing phones only', (select count(*) = 1 from public.listing_phones()));
delete from storage.objects where bucket_id = 'business-media';
select test.ok('it can delete its own photo', not exists (select 1 from storage.objects));

select test.login('admin');
select test.ok('an admin sees every account', (select count(*) = 3 from public.businesses where email is not null));
select test.ok('and every listing phone', (select count(*) = 3 from public.listing_phones()));
