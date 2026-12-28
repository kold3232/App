-- More things only RockServ may decide, closing gaps the earlier admin-only
-- lock left open (issue #36). A signed-in business could insert a category
-- proposal that was already 'approved', or an employee-access request that
-- already carried an approval and seat count. The app never does this; the
-- database just did not stop it. Same rule as before: only an admin, or the
-- server (auth.uid() is null), may set these.

create or replace function public.guard_proposed_category_review()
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
    new.status := 'pending';
    new.reviewed_at := null;
  else
    new.status := old.status;
    new.reviewed_at := old.reviewed_at;
  end if;
  return new;
end $$;

drop trigger if exists guard_proposed_category_review on public.proposed_categories;
create trigger guard_proposed_category_review
  before insert or update on public.proposed_categories
  for each row execute function public.guard_proposed_category_review();

create or replace function public.guard_access_request_review()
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
    new.status := 'pending';
    new.seats_approved := null;
    new.admin_note := '';
    new.reviewed_at := null;
  else
    new.status := old.status;
    new.seats_approved := old.seats_approved;
    new.admin_note := old.admin_note;
    new.reviewed_at := old.reviewed_at;
  end if;
  return new;
end $$;

drop trigger if exists guard_access_request_review on public.employee_access_requests;
create trigger guard_access_request_review
  before insert or update on public.employee_access_requests
  for each row execute function public.guard_access_request_review();
