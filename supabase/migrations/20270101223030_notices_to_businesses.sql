-- Notifications the team writes and pushes to businesses' phones.
--
-- One row for each one sent: what it said, who sent it, when, and to whom.
-- Nobody can write here from the app. The send-business-notice function does,
-- after checking the sender is an admin, and it cannot be edited afterwards.
create table public.business_notices (
  -- Made on the sender's screen, so pressing Send twice is still one notice.
  id uuid primary key,
  title text not null check (char_length(title) between 1 and 60),
  body text not null check (char_length(body) between 1 and 240),
  sent_by uuid references auth.users (id) on delete set null,
  -- Kept beside the id so the record still says who after an account is deleted.
  sent_by_email text not null default '',
  created_at timestamptz not null default now(),
  business_ids uuid[] not null,
  businesses_reached int not null default 0,
  phones_reached int not null default 0,
  -- Null until it finishes. 'failed' means no phone got it.
  outcome text check (outcome in ('sent', 'failed'))
);
alter table public.business_notices enable row level security;
revoke all on public.business_notices from public, anon, authenticated;
grant select on public.business_notices to authenticated;
grant all on public.business_notices to service_role;

create policy "Admins can see what was sent"
  on public.business_notices for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

-- Who can be sent one: approved, not suspended, account not closed.
create function public.can_get_notices(b public.businesses)
returns boolean language sql immutable set search_path = public as $$
  select b.is_approved and b.application_status = 'approved' and b.business_status = 'active' and b.closed_at is null
$$;
revoke execute on function public.can_get_notices(public.businesses) from public, anon, authenticated;
grant execute on function public.can_get_notices(public.businesses) to service_role;

-- The list an admin picks from. It says whether a business has a phone that
-- gets alerts, never the phone's token.
create function public.notice_audience()
returns table (business_id uuid, name text, category_ids text[], has_phone boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.admins a where a.id = auth.uid()) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return query
    select b.id, b.name,
      coalesce((select array_agg(distinct c) from public.business_listings l, unnest(l.category_ids) c
                where l.business_id = b.id and l.closed_at is null), '{}'),
      exists (select 1 from public.push_tokens t where t.user_id = b.id)
    from public.businesses b
    where public.can_get_notices(b)
    order by lower(b.name), b.id;
end $$;
revoke execute on function public.notice_audience() from public, anon;
grant execute on function public.notice_audience() to authenticated, service_role;

-- Writes the notice down and hands back the phones to push to, in one step and
-- one at a time, so a double tap or two admins at once cannot send it twice.
--
-- status: 'go' (send it), 'already' (this one has been started before),
--         'same_words' (somebody here got exactly this in the last hour),
--         'nobody' (none of them can be sent one).
create function public.start_business_notice(p_id uuid, p_admin uuid, p_title text, p_body text, p_business_ids uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  ids uuid[];
begin
  if not exists (select 1 from public.admins a where a.id = p_admin) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtext('business_notices'));

  if exists (select 1 from public.business_notices n where n.id = p_id) then
    return jsonb_build_object('status', 'already');
  end if;
  select array_agg(b.id) into ids from public.businesses b
    where b.id = any (p_business_ids) and public.can_get_notices(b);
  if ids is null then
    return jsonb_build_object('status', 'nobody');
  end if;
  if exists (
    select 1 from public.business_notices n
    where n.created_at > now() - interval '1 hour' and n.outcome is distinct from 'failed'
      and lower(n.title) = lower(p_title) and lower(n.body) = lower(p_body) and n.business_ids && ids
  ) then
    return jsonb_build_object('status', 'same_words');
  end if;

  insert into public.business_notices (id, title, body, sent_by, sent_by_email, business_ids)
    values (p_id, p_title, p_body, p_admin, coalesce((select u.email from auth.users u where u.id = p_admin), ''), ids);
  return jsonb_build_object(
    'status', 'go',
    'businesses', cardinality(ids),
    'phones', coalesce((select jsonb_agg(jsonb_build_object('token', t.token, 'business_id', t.user_id))
                        from public.push_tokens t where t.user_id = any (ids)), '[]'::jsonb));
end $$;
revoke execute on function public.start_business_notice(uuid, uuid, text, text, uuid[]) from public, anon, authenticated;
grant execute on function public.start_business_notice(uuid, uuid, text, text, uuid[]) to service_role;
