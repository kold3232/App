-- What somebody can see without signing in. Nothing here changes what any
-- version of the app asks for, so older phones carry on as they were.

-- 1. The photo store. Photos open from their own link, which does not go
-- through this rule. All it added was a list of every file. People still need
-- to see their own folder: replacing or deleting a file looks it up first.
drop policy if exists "Business media is publicly readable" on storage.objects;
drop policy if exists "People can look up their own media" on storage.objects;
create policy "People can look up their own media"
  on storage.objects for select
  using (bucket_id = 'business-media' and (storage.foldername(name))[1] = auth.uid()::text);

-- 2. Businesses. These three are all the app asks for before sign-in. A column
-- added later stays hidden from visitors unless it is granted here.
revoke select on public.businesses from anon;
grant select (id, is_approved, business_status) on public.businesses to anon;

-- 3. Listings are public, apart from what is between the business and RockServ.
revoke select on public.business_listings from anon;
grant select (
  id, business_id, name, phone, category_ids, tagline, description, price_range, services, available_now,
  cover_photo_url, created_at, display_priority, live_booking_enabled, booking_days, booking_start_minute,
  booking_end_minute, booking_slot_minutes, booking_horizon_days, listing_status, closed_at
) on public.business_listings to anon;

-- 4. The app now uses these two instead of reading them from the tables.
-- Which businesses customers can book.
create or replace function public.open_business_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.businesses where is_approved and business_status = 'active';
$$;
revoke all on function public.open_business_ids() from public;
grant execute on function public.open_business_ids() to anon, authenticated;

-- The phone number on a listing, for the business it belongs to and for admins.
create or replace function public.listing_phones()
returns table (listing_id uuid, phone text)
language sql
stable
security definer
set search_path = public
as $$
  select l.id, l.phone from public.business_listings l
   where l.business_id = auth.uid()
      or exists (select 1 from public.admins a where a.id = auth.uid());
$$;
revoke all on function public.listing_phones() from public, anon;
grant execute on function public.listing_phones() to authenticated;
