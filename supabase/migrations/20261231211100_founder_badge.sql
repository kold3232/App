-- Which live listings belong to a founder, for the badge customers see. Only
-- the listing ids: what a founder pays stays between them and RockServ.
create function public.founder_listings()
returns setof uuid language sql stable security definer set search_path = public as $$
  select l.id from public.business_listings l join public.businesses b on b.id = l.business_id
  where b.founder_since is not null and b.is_approved and b.business_status = 'active'
    and l.listing_status = 'approved' and l.closed_at is null
$$;
revoke execute on function public.founder_listings() from public;
grant execute on function public.founder_listings() to anon, authenticated, service_role;
