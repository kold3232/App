-- Notifications the team writes and pushes to businesses and customers.
--
-- One row for each one sent: what it said, who sent it, when, and to whom.
-- Nobody can write here from the app. The send-notice function does,
-- after checking the sender is an admin, and it cannot be edited afterwards.
create table public.notices (
  -- Made on the sender's screen, so pressing Send twice is still one notice.
  id uuid primary key,
  -- 'news' about using RockServ goes to anybody picked. An 'offer' only goes to
  -- the ones who have agreed to offers.
  kind text not null check (kind in ('news', 'offer')),
  title text not null check (char_length(title) between 1 and 60),
  body text not null check (char_length(body) between 1 and 240),
  sent_by uuid references auth.users (id) on delete set null,
  -- Kept beside the id so the record still says who after an account is deleted.
  sent_by_email text not null default '',
  created_at timestamptz not null default now(),
  business_ids uuid[] not null,
  businesses_reached int not null default 0,
  -- Which customers, if any: 'all', the ones who have 'asked' for a job, or
  -- the 'new' ones who have not. How many, not who.
  customer_group text check (customer_group in ('all', 'asked', 'new')),
  customers int not null default 0,
  customers_reached int not null default 0,
  phones_reached int not null default 0,
  -- Null until it finishes. 'failed' means no phone got it.
  outcome text check (outcome in ('sent', 'failed'))
);
alter table public.notices enable row level security;
revoke all on public.notices from public, anon, authenticated;
grant select on public.notices to authenticated;
grant all on public.notices to service_role;

create policy "Admins can see what was sent"
  on public.notices for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

-- Which businesses can be sent one: approved, not suspended, account not closed.
create function public.can_get_notices(b public.businesses)
returns boolean language sql immutable set search_path = public as $$
  select b.is_approved and b.application_status = 'approved' and b.business_status = 'active' and b.closed_at is null
$$;
revoke execute on function public.can_get_notices(public.businesses) from public, anon, authenticated;
grant execute on function public.can_get_notices(public.businesses) to service_role;

-- Which customers can. A deleted account has no row here any more. Customers
-- cannot be suspended, but somebody whose business is stays out of this too.
create function public.notice_customers()
returns table (user_id uuid, grp text)
language sql stable security definer set search_path = public as $$
  select c.id, case when exists (select 1 from public.service_requests r where r.customer_id = c.id) then 'asked' else 'new' end
  from public.customers c
  where not exists (select 1 from public.businesses b where b.id = c.id and b.business_status = 'suspended')
$$;
revoke execute on function public.notice_customers() from public, anon, authenticated;
grant execute on function public.notice_customers() to service_role;

-- How many customers there are in each group, for the admin's page. Never who.
create function public.notice_customer_counts()
returns table (grp text, people int, with_phone int, offers int, offers_with_phone int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.admins a where a.id = auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return query
    select x.grp, count(*)::int, (count(*) filter (where x.phone))::int, (count(*) filter (where x.agreed))::int, (count(*) filter (where x.agreed and x.phone))::int
    from (select c.grp, public.wants_offers(c.user_id) as agreed, exists (select 1 from public.push_tokens t where t.user_id = c.user_id) as phone
          from public.notice_customers() c) x
    group by x.grp;
end $$;
revoke execute on function public.notice_customer_counts() from public, anon;
grant execute on function public.notice_customer_counts() to authenticated, service_role;

-- The businesses an admin picks from. It says whether each has a phone that
-- gets alerts, never the phone's token. customer_grp is set when the same
-- login is a customer too, so the page does not count them twice.
create function public.notice_audience()
returns table (business_id uuid, name text, category_ids text[], has_phone boolean, customer_grp text, offers boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.admins a where a.id = auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return query
    select b.id, b.name,
      coalesce((select array_agg(distinct c) from public.business_listings l, unnest(l.category_ids) c
                where l.business_id = b.id and l.closed_at is null), '{}'),
      exists (select 1 from public.push_tokens t where t.user_id = b.id),
      c.grp, public.wants_offers(b.id)
    from public.businesses b left join public.notice_customers() c on c.user_id = b.id
    where public.can_get_notices(b)
    order by lower(b.name), b.id;
end $$;
revoke execute on function public.notice_audience() from public, anon;
grant execute on function public.notice_audience() to authenticated, service_role;

-- Writes the notice down and hands back the phones to push to, in one step and
-- one at a time, so a double tap or two admins at once cannot send it twice.
--
-- status: 'go' (send it), 'already' (this one has been started before),
--         'same_words' (some of them got exactly this in the last hour),
--         'nobody' (none of them can be sent one, or have agreed to offers).
--
-- Somebody who is both a business and a customer counts once, as a business.
create function public.start_notice(p_id uuid, p_admin uuid, p_kind text, p_title text, p_body text, p_business_ids uuid[], p_customers text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  ids uuid[];
  buyers uuid[] := '{}';
begin
  if not exists (select 1 from public.admins a where a.id = p_admin) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtext('notices'));

  if exists (select 1 from public.notices n where n.id = p_id) then
    return jsonb_build_object('status', 'already');
  end if;
  select coalesce(array_agg(b.id), '{}') into ids from public.businesses b
    where b.id = any (p_business_ids) and public.can_get_notices(b) and (p_kind = 'news' or public.wants_offers(b.id));
  if p_customers is not null then
    select coalesce(array_agg(c.user_id), '{}') into buyers from public.notice_customers() c
      where p_customers in ('all', c.grp) and c.user_id <> all (ids) and (p_kind = 'news' or public.wants_offers(c.user_id));
  end if;
  if cardinality(ids) + cardinality(buyers) = 0 then
    return jsonb_build_object('status', 'nobody');
  end if;
  if exists (
    select 1 from public.notices n
    where n.created_at > now() - interval '1 hour' and n.outcome is distinct from 'failed'
      and lower(n.title) = lower(p_title) and lower(n.body) = lower(p_body)
      and (n.business_ids && ids
        or n.customer_group = p_customers or (n.customer_group is not null and p_customers = 'all') or (n.customer_group = 'all' and p_customers is not null))
  ) then
    return jsonb_build_object('status', 'same_words');
  end if;

  insert into public.notices (id, kind, title, body, sent_by, sent_by_email, business_ids, customer_group, customers)
    values (p_id, p_kind, p_title, p_body, p_admin, coalesce((select u.email from auth.users u where u.id = p_admin), ''), ids, p_customers, cardinality(buyers));
  return jsonb_build_object(
    'status', 'go',
    'businesses', cardinality(ids),
    'customers', cardinality(buyers),
    'phones', coalesce((select jsonb_agg(jsonb_build_object('token', t.token, 'user_id', t.user_id, 'business', t.user_id = any (ids)))
                        from public.push_tokens t where t.user_id = any (ids || buyers)), '[]'::jsonb));
end $$;
revoke execute on function public.start_notice(uuid, uuid, text, text, text, uuid[], text) from public, anon, authenticated;
grant execute on function public.start_notice(uuid, uuid, text, text, text, uuid[], text) to service_role;
