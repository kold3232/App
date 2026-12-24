-- Listing approval, by Kylan. Was supabase/listing-approval.sql on the web-app
-- branch. The app on phones has relied on it since 8 December, so it may well
-- have been run by hand already: nothing here changes anything the second time.
--
-- What it does
-- 1. Every listing gets a status: pending, approved or rejected.
--    Listings that exist today are marked approved, so nothing currently
--    live disappears. New listings start as pending.
-- 2. Customers only see approved listings (and their gallery photos).
-- 3. Only an admin can change a listing's status. A business editing a
--    rejected listing sends it back to pending for another look.
-- 4. Admins can create, edit and delete any business's listing and its
--    gallery photos, so RockServ can build pages for businesses.

-- 1. Status columns. Added with default 'approved' so every existing row is
-- approved, then the default switches to 'pending' for everything new.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'business_listings' and column_name = 'listing_status'
  ) then
    alter table public.business_listings add column listing_status text not null default 'approved';
    alter table public.business_listings alter column listing_status set default 'pending';
  end if;
end $$;

alter table public.business_listings
  add column if not exists listing_rejection_reason text not null default '';

alter table public.business_listings drop constraint if exists business_listings_listing_status_check;
alter table public.business_listings
  add constraint business_listings_listing_status_check
  check (listing_status in ('pending', 'approved', 'rejected'));

create index if not exists business_listings_listing_status_idx on public.business_listings (listing_status);

-- 2. Customers see approved listings of approved, active businesses only.
drop policy if exists "Anyone can view listings of approved businesses" on public.business_listings;
create policy "Anyone can view listings of approved businesses"
  on public.business_listings for select
  using (
    listing_status = 'approved'
    and exists (
      select 1 from public.businesses b
      where b.id = business_listings.business_id
        and b.is_approved = true
        and b.business_status = 'active'
    )
  );

drop policy if exists "Anyone can view gallery images of visible listings" on public.business_gallery_images;
create policy "Anyone can view gallery images of visible listings"
  on public.business_gallery_images for select
  using (
    exists (
      select 1 from public.business_listings l
      join public.businesses b on b.id = l.business_id
      where l.id = business_gallery_images.listing_id
        and l.listing_status = 'approved'
        and b.is_approved = true
        and b.business_status = 'active'
    )
  );

-- 3. Only admins (or the service role / SQL editor, where auth.uid() is null)
-- can set a status. Anyone else's insert is forced to pending; their update
-- keeps the old status, except that editing a rejected listing resubmits it.
create or replace function public.guard_listing_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_admin boolean := auth.uid() is null
    or exists (select 1 from public.admins a where a.id = auth.uid());
begin
  if is_admin then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.listing_status := 'pending';
    new.listing_rejection_reason := '';
  elsif old.listing_status = 'rejected' then
    new.listing_status := 'pending';
    new.listing_rejection_reason := old.listing_rejection_reason;
  else
    new.listing_status := old.listing_status;
    new.listing_rejection_reason := old.listing_rejection_reason;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_listing_status on public.business_listings;
create trigger guard_listing_status
  before insert or update on public.business_listings
  for each row execute function public.guard_listing_status();

-- 4. Admins can build and maintain listings for businesses.
-- (Admins could already view and update any listing.)
drop policy if exists "Admins can create any listing" on public.business_listings;
create policy "Admins can create any listing"
  on public.business_listings for insert
  with check (exists (select 1 from public.admins a where a.id = auth.uid()));

drop policy if exists "Admins can delete any listing" on public.business_listings;
create policy "Admins can delete any listing"
  on public.business_listings for delete
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

drop policy if exists "Admins can view all gallery images" on public.business_gallery_images;
create policy "Admins can view all gallery images"
  on public.business_gallery_images for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

drop policy if exists "Admins can add gallery images to any listing" on public.business_gallery_images;
create policy "Admins can add gallery images to any listing"
  on public.business_gallery_images for insert
  with check (exists (select 1 from public.admins a where a.id = auth.uid()));

drop policy if exists "Admins can delete any gallery image" on public.business_gallery_images;
create policy "Admins can delete any gallery image"
  on public.business_gallery_images for delete
  using (exists (select 1 from public.admins a where a.id = auth.uid()));
