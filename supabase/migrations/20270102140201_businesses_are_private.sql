-- Anybody with an account could read a whole row of businesses: the email,
-- phone number, commission rate, Stripe account and the team's notes of every
-- approved business. 20261231181000 stopped that for visitors. This stops it
-- for everybody else, now that the app no longer reads other people's rows.
--
-- A business still sees its own row, and admins see them all.
--
-- A phone still on an app from before open_business_ids() shows its signed-in
-- owner an empty Browse page until the app has been opened twice.
alter policy "Anyone can view approved businesses" on public.businesses to anon;

-- These two looked the business up as the person asking, who can no longer see it.
alter policy "Anyone can view listings of approved businesses" on public.business_listings
  using (listing_status = 'approved' and closed_at is null and business_id in (select public.open_business_ids()));
alter policy "Anyone can view gallery images of visible listings" on public.business_gallery_images
  using (exists (select 1 from public.business_listings l
    where l.id = listing_id and l.listing_status = 'approved' and l.business_id in (select public.open_business_ids())));
