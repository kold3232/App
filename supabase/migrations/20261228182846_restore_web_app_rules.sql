-- The web app shares this database, and lives in another repository. Two of its
-- rules were undone by migrations here that did not know about it.

-- 1. RockServ can pause one listing. 20261224180000_listing_approval put back an
-- older list of statuses without 'paused', so pausing failed. A business still
-- cannot pause or unpause its own (guard_listing_status), and customers only
-- ever see 'approved'.
alter table public.business_listings drop constraint if exists business_listings_listing_status_check;
alter table public.business_listings
  add constraint business_listings_listing_status_check
  check (listing_status in ('pending', 'approved', 'rejected', 'paused'));

-- 2. 20261226184648_admin_only_lock replaced a newer version of this that also
-- protected the last four. Without them a business could mark itself as not
-- needing its insurance and ID checked, or clear an overdue commission date.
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
    new.commission_rate := null;
    new.commission_due_since := null;
    new.paused_reason := null;
    new.vetting_waived := false;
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
  new.commission_rate := old.commission_rate;
  new.commission_due_since := old.commission_due_since;
  new.paused_reason := old.paused_reason;
  new.vetting_waived := old.vetting_waived;
  return new;
end $$;
