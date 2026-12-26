-- Things only RockServ may change about a business, by Kylan. Was
-- supabase/web-security.sql on the web-app branch, to be run by hand, and
-- nobody could say whether it had been. If it was, nothing changes here.
--
-- A signed-in business could call the database directly and approve itself, lift
-- its own suspension, give itself staff seats, or point its payouts at another
-- business's Stripe account. The app never did any of this; the database just
-- did not stop it. These now stay as they were unless the change comes from an
-- admin or from the server, where auth.uid() is null.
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

-- Same for display_priority, which decides who sorts first in search.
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
