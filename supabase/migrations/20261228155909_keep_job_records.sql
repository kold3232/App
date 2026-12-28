-- Deleting an account no longer takes jobs and payments with it.
--
-- Deleting a business used to delete its listings, and through them every job,
-- chat and payment record, including jobs a customer had paid for. Now an
-- account cannot be deleted while a job is open, and a business that has done
-- jobs is closed instead: the login, contact details, photos, documents and
-- staff go, and the listing disappears, but the jobs and payments stay.
--
-- destructive-ok: the deletes below are the personal details of somebody who
-- has just asked for their own account to be deleted, as before.
alter table public.businesses add column if not exists closed_at timestamptz;
alter table public.business_listings add column if not exists closed_at timestamptz;

-- The database itself now refuses to lose these, whoever is asking.
alter table public.job_payments drop constraint if exists job_payments_request_id_fkey;
alter table public.job_payments add constraint job_payments_request_id_fkey
  foreign key (request_id) references public.service_requests (id) on delete restrict;
alter table public.service_requests drop constraint if exists service_requests_listing_id_fkey;
alter table public.service_requests add constraint service_requests_listing_id_fkey
  foreign key (listing_id) references public.business_listings (id) on delete restrict;
-- A closed business outlives its login. The trigger on auth.users below does
-- what this used to, so removing somebody in the dashboard still works.
alter table public.businesses drop constraint if exists businesses_id_fkey;

-- A job somebody is still waiting on: not finished, or finished and not paid
-- for. One that was refunded is over.
create or replace function public.job_is_open(r public.service_requests)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select r.status = 'accepted'
      or (r.status = 'pending' and (r.quote_accepted or exists (
            select 1 from public.job_payments p where p.request_id = r.id and p.status = 'paid')))
      or (r.status = 'completed' and coalesce(r.job_value, 0) > 0 and not r.commission_paid
          and not exists (select 1 from public.job_payments p
                           where p.request_id = r.id and p.kind = 'final' and p.status in ('paid', 'refunded')));
$$;

create or replace function public.close_account(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  waiting text;
begin
  -- Held until this finishes, so a new job cannot arrive halfway through.
  perform 1 from public.business_listings where business_id = p_user for update;

  -- A business can answer a request, so one it has not answered is open too.
  select string_agg('#' || r.case_number, ', ' order by r.case_number) into waiting
    from public.service_requests r join public.business_listings l on l.id = r.listing_id
   where l.business_id = p_user and (r.status = 'pending' or public.job_is_open(r));
  if waiting is not null then
    raise exception 'You still have open jobs: case %. Decline, cancel or finish them, and wait for any payment that is due. Then you can delete your account.', waiting;
  end if;

  select string_agg('#' || r.case_number, ', ' order by r.case_number) into waiting
    from public.service_requests r
   where r.customer_id = p_user and public.job_is_open(r);
  if waiting is not null then
    raise exception 'You still have open jobs: case %. Pay for any that are finished, or ask the business in the chat to cancel. Then you can delete your account.', waiting;
  end if;

  -- From here on this is RockServ tidying up, not the person editing a job, so
  -- the rules about who may change what do not apply.
  perform set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);

  -- As a customer. Requests nobody took on are withdrawn. The rest keep the job
  -- and lose the person.
  delete from public.service_request_contacts c using public.service_requests r
   where r.id = c.request_id and r.customer_id = p_user;
  update public.service_requests
     set customer_display_name = 'Deleted user', area = '',
         status = case when status = 'pending' then 'declined' else status end
   where customer_id = p_user;
  delete from public.customers where id = p_user;

  -- As a business. Nothing to keep if it never had a job.
  if not exists (
    select 1 from public.service_requests r join public.business_listings l on l.id = r.listing_id
     where l.business_id = p_user
  ) then
    delete from public.businesses where id = p_user;
    return;
  end if;

  -- The name stays, because it is who the customer paid.
  update public.businesses
     set closed_at = coalesce(closed_at, now()), business_status = 'suspended', is_approved = false,
         email = '', phone = ''
   where id = p_user;
  update public.business_listings
     set closed_at = coalesce(closed_at, now()), phone = '', tagline = '', description = '',
         services = '[]', cover_photo_url = null, available_now = false, live_booking_enabled = false
   where business_id = p_user;
  delete from public.business_gallery_images g using public.business_listings l
   where l.id = g.listing_id and l.business_id = p_user;
  delete from public.business_documents where business_id = p_user;
  delete from public.calendar_entries where business_id = p_user;
  delete from public.employee_access_requests where business_id = p_user;
  delete from public.business_employees where business_id = p_user;
end $$;

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'You need to be signed in to delete your account.';
  end if;
  perform public.close_account(uid);
  -- Ends the login. Cascades through auth's own sessions and identities.
  delete from auth.users where id = uid;
end $$;

-- The same rules when somebody is removed from the Supabase dashboard.
create or replace function public.close_account_with_login()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.close_account(old.id);
  return old;
end $$;
drop trigger if exists close_account_with_login on auth.users;
create trigger close_account_with_login
  before delete on auth.users
  for each row execute function public.close_account_with_login();

-- Deleting one listing: the same, for that listing. The app asks to delete it
-- and gets what it wanted, a listing nobody can see, with its jobs kept.
create or replace function public.keep_listing_records()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  waiting text;
begin
  if not exists (select 1 from public.service_requests where listing_id = old.id) then
    return old;
  end if;
  select string_agg('#' || r.case_number, ', ' order by r.case_number) into waiting
    from public.service_requests r
   where r.listing_id = old.id and (r.status = 'pending' or public.job_is_open(r));
  if waiting is not null then
    raise exception 'This listing still has open jobs: case %. Decline, cancel or finish them, and wait for any payment that is due. Then you can delete it.', waiting;
  end if;
  update public.business_listings
     set closed_at = coalesce(closed_at, now()), phone = '', tagline = '', description = '',
         services = '[]', cover_photo_url = null, available_now = false, live_booking_enabled = false
   where id = old.id;
  delete from public.business_gallery_images where listing_id = old.id;
  return null;
end $$;
drop trigger if exists keep_listing_records on public.business_listings;
create trigger keep_listing_records
  before delete on public.business_listings
  for each row execute function public.keep_listing_records();

-- Closing a business goes through close_account. Removing the row by hand would
-- leave its jobs belonging to nobody.
create or replace function public.keep_business_records()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.service_requests r join public.business_listings l on l.id = r.listing_id where l.business_id = old.id) then
    raise exception 'This business has jobs on record, so it cannot be deleted. Delete its login instead, which closes the business and keeps the records.';
  end if;
  return old;
end $$;
drop trigger if exists keep_business_records on public.businesses;
create trigger keep_business_records
  before delete on public.businesses
  for each row execute function public.keep_business_records();

-- A closed listing is gone as far as anybody else can tell, and stays gone.
drop policy if exists "Anyone can view listings of approved businesses" on public.business_listings;
create policy "Anyone can view listings of approved businesses"
  on public.business_listings for select
  using (
    listing_status = 'approved'
    and closed_at is null
    and exists (
      select 1 from public.businesses b
      where b.id = business_listings.business_id
        and b.is_approved = true
        and b.business_status = 'active'
    )
  );

create or replace function public.guard_closed_listing()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.business_listings l where l.id = new.listing_id and l.closed_at is not null) then
    raise exception 'This business is no longer on RockServ.';
  end if;
  return new;
end $$;
drop trigger if exists service_requests_guard_closed_listing on public.service_requests;
create trigger service_requests_guard_closed_listing
  before insert on public.service_requests
  for each row execute function public.guard_closed_listing();

create or replace function public.guard_closed_at()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is not null and current_user in ('authenticated', 'anon') then
    new.closed_at := old.closed_at;
  end if;
  return new;
end $$;
drop trigger if exists guard_closed_at on public.business_listings;
create trigger guard_closed_at before update on public.business_listings
  for each row execute function public.guard_closed_at();
drop trigger if exists guard_closed_at on public.businesses;
create trigger guard_closed_at before update on public.businesses
  for each row execute function public.guard_closed_at();

-- Both of these looked the job up through its listing, so a customer lost sight
-- of what they had paid as soon as the listing was hidden for any reason.
drop policy if exists "Job parties can view payments" on public.job_payments;
create policy "Job parties can view payments"
  on public.job_payments for select
  using (
    exists (
      select 1 from public.service_requests r
      where r.id = job_payments.request_id
        and (r.customer_id = auth.uid()
          or exists (select 1 from public.business_listings l where l.id = r.listing_id and l.business_id = auth.uid()))
    )
  );
drop policy if exists "Participants can view chat messages" on public.chat_messages;
create policy "Participants can view chat messages"
  on public.chat_messages for select
  using (
    exists (
      select 1 from public.service_requests r
      where r.id = chat_messages.request_id
        and (r.customer_id = auth.uid()
          or exists (select 1 from public.business_listings l where l.id = r.listing_id and l.business_id = auth.uid()))
    )
  );

revoke all on function public.job_is_open(public.service_requests) from public, anon, authenticated;
revoke all on function public.close_account(uuid) from public, anon, authenticated;
revoke all on function public.close_account_with_login() from public, anon, authenticated;
