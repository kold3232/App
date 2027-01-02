-- Team seats. The first 20 businesses, the founders, get 2 free for as long as
-- they are founders. Nobody else gets any free: an admin adds the ones they pay
-- for. businesses.employee_seats stays the total, free and paid together,
-- because the app already on people's phones reads it that way.

create function public.team_seats_for_founders()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.founder_since is not null and old.founder_since is null then
    new.employee_seats := new.employee_seats + 2;
  elsif tg_op = 'UPDATE' and new.founder_since is null and old.founder_since is not null then
    new.employee_seats := greatest(new.employee_seats - 2, 0);
  elsif new.founder_since is not null then
    new.employee_seats := greatest(new.employee_seats, 2);
  end if;
  return new;
end $$;
revoke execute on function public.team_seats_for_founders() from public, anon, authenticated;
-- Named to run last, after the triggers that undo what a business may not change.
create trigger team_seats_for_founders before insert or update on public.businesses
  for each row execute function public.team_seats_for_founders();

-- Founders already marked get theirs. Seats given by hand before today stay.
update public.businesses set employee_seats = greatest(employee_seats, 2) where founder_since is not null;

-- Turning someone back on takes a seat too. Only adding was checked, so
-- disabling one person, adding another and re-enabling the first went past the
-- limit. The lock stops two people being added into the same last seat.
create or replace function public.enforce_employee_seat_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  seats int;
  used int;
begin
  if new.status = 'disabled' or (tg_op = 'UPDATE' and old.status <> 'disabled') then
    return new;
  end if;
  select employee_seats into seats from public.businesses where id = new.business_id for update;
  select count(*) into used from public.business_employees
    where business_id = new.business_id and status <> 'disabled' and id <> new.id;
  if used >= coalesce(seats, 0) then
    raise exception 'All your team seats are in use.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke execute on function public.enforce_employee_seat_limit() from public, anon, authenticated;
create or replace trigger business_employees_seat_limit
  before insert or update of status on public.business_employees
  for each row execute function public.enforce_employee_seat_limit();

-- What a business has, for its own team page and the admin's.
create function public.team_seats(p_business uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  target uuid := coalesce(p_business, auth.uid());
begin
  if target is null or (target is distinct from auth.uid() and not exists (select 1 from public.admins a where a.id = auth.uid())) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return (
    select jsonb_build_object(
      'free', f.free,
      'paid', greatest(b.employee_seats - f.free, 0),
      'used', (select count(*) from public.business_employees e where e.business_id = b.id and e.status <> 'disabled'))
    from public.businesses b
    cross join lateral (select case when b.founder_since is not null then 2 else 0 end as free) f
    where b.id = target
  );
end $$;
revoke execute on function public.team_seats(uuid) from public, anon;
grant execute on function public.team_seats(uuid) to authenticated, service_role;

-- An admin says how many seats a business pays for. Free ones come on top.
-- Lowering it removes nobody; it stops the business adding anyone.
create function public.set_paid_seats(p_business uuid, p_paid int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.admins a where a.id = auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_paid is null or p_paid not between 0 and 200 then
    raise exception 'Paid seats have to be between 0 and 200.';
  end if;
  update public.businesses
    set employee_seats = p_paid + case when founder_since is not null then 2 else 0 end
    where id = p_business;
end $$;
revoke execute on function public.set_paid_seats(uuid, int) from public, anon;
grant execute on function public.set_paid_seats(uuid, int) to authenticated, service_role;
