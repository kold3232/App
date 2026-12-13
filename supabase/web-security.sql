-- RockServ — lock the admin-only columns on businesses
-- Found while getting the app ready for the web, where anyone can open the
-- browser console and call Supabase directly with their own login.
--
-- The policy "Businesses can update their own account" (and the insert policy)
-- only check that the row is theirs. They do not limit WHICH columns change,
-- and no trigger did either. So a signed-in business could, with one request:
--   * approve itself              (is_approved, application_status)
--   * undo a suspension           (business_status)
--   * give itself staff seats     (employee_seats)
--   * point stripe_account_id at another business's Stripe account, then ask
--     connect-dashboard-link / connect-onboard for a login link to THAT account
--   * claim card payments are switched on (stripe_*_enabled)
-- The app never does any of this; the database just did not stop it.
--
-- This trigger keeps those columns as they were unless the change comes from
-- an admin, or from the service role (Edge Functions, SQL editor), where
-- auth.uid() is null. verification_status already has its own trigger.
--
-- Safe to run more than once. Nothing in the app needs changing.

create or replace function public.guard_business_admin_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null
     or exists (select 1 from public.admins a where a.id = auth.uid()) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- A new sign-up always starts waiting for approval, with nothing granted.
    new.is_approved := false;
    new.application_status := 'pending';
    new.business_status := 'active';
    new.rejection_reason := '';
    new.employee_seats := 0;
    new.stripe_account_id := null;
    new.stripe_charges_enabled := false;
    new.stripe_payouts_enabled := false;
    new.stripe_details_submitted := false;
    return new;
  end if;

  new.is_approved := old.is_approved;
  new.application_status := old.application_status;
  new.business_status := old.business_status;
  new.rejection_reason := old.rejection_reason;
  new.employee_seats := old.employee_seats;
  new.stripe_account_id := old.stripe_account_id;
  new.stripe_charges_enabled := old.stripe_charges_enabled;
  new.stripe_payouts_enabled := old.stripe_payouts_enabled;
  new.stripe_details_submitted := old.stripe_details_submitted;
  return new;
end $$;

drop trigger if exists guard_business_admin_columns on public.businesses;
create trigger guard_business_admin_columns
  before insert or update on public.businesses
  for each row execute function public.guard_business_admin_columns();

-- Check after running (as a business login, not the SQL editor, which bypasses
-- it): updating is_approved on your own row should leave it unchanged.

-- Same gap on listings: display_priority decides who sorts first in search,
-- and only an admin is meant to set it. A business could raise its own.
create or replace function public.guard_listing_priority()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null
     or exists (select 1 from public.admins a where a.id = auth.uid()) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.display_priority := 0;
  else
    new.display_priority := old.display_priority;
  end if;
  return new;
end $$;

drop trigger if exists guard_listing_priority on public.business_listings;
create trigger guard_listing_priority
  before insert or update on public.business_listings
  for each row execute function public.guard_listing_priority();
