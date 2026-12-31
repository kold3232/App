-- Who agreed to the Terms and Privacy Policy, which version, and when. Until
-- now the phone only remembered that somebody had pressed the button.
--
-- `version` is the date shown at the top of the documents (LEGAL_LAST_UPDATED
-- in src/data/legalContent.ts). accepted_at is when the button was pressed,
-- which can be before the account existed. recorded_at is when it got here.
--
-- The row goes when the account is deleted. What was agreed on each job is
-- kept separately, in quote_acceptances.
create table public.legal_acceptances (
  user_id uuid not null references auth.users (id) on delete cascade,
  version text not null check (length(version) between 1 and 60),
  accepted_at timestamptz not null,
  recorded_at timestamptz not null default now(),
  primary key (user_id, version)
);

alter table public.legal_acceptances enable row level security;
revoke all on public.legal_acceptances from public, anon, authenticated;
grant select on public.legal_acceptances to authenticated;
grant all on public.legal_acceptances to service_role;

create policy "People can see what they accepted"
  on public.legal_acceptances for select
  using (auth.uid() = user_id);
create policy "Admins can see who accepted"
  on public.legal_acceptances for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

-- The only way in. The first record of a version stands: sending it again
-- changes nothing, and nobody can edit or remove one.
create function public.record_legal_acceptance(p_version text, p_accepted_at timestamptz default now())
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in.';
  end if;
  insert into public.legal_acceptances (user_id, version, accepted_at)
  -- A phone with its clock set ahead cannot have accepted in the future.
  values (auth.uid(), p_version, least(coalesce(p_accepted_at, now()), now()))
  on conflict (user_id, version) do nothing;
end $$;
revoke execute on function public.record_legal_acceptance(text, timestamptz) from public, anon;
grant execute on function public.record_legal_acceptance(text, timestamptz) to authenticated;
