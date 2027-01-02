-- Who has agreed to be sent offers and news from RockServ, and when.
--
-- A row for every change of mind, with the words they were shown, and none is
-- ever edited. The newest one counts. No row means they have not agreed, which
-- is where every account from before today starts. They go with the account.
create table public.offer_choices (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  agreed boolean not null,
  place text not null check (place in ('sign-up', 'settings')),
  wording text not null check (length(wording) between 1 and 300),
  chosen_at timestamptz not null default now()
);
create index offer_choices_user_id_idx on public.offer_choices (user_id, id desc);

alter table public.offer_choices enable row level security;
revoke all on public.offer_choices from public, anon, authenticated;
grant select on public.offer_choices to authenticated;
grant all on public.offer_choices to service_role;
create policy "People can see what they chose"
  on public.offer_choices for select
  using (auth.uid() = user_id);

create function public.wants_offers(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select c.agreed from public.offer_choices c where c.user_id = p_user order by c.id desc limit 1), false)
$$;
revoke execute on function public.wants_offers(uuid) from public, anon, authenticated;
grant execute on function public.wants_offers(uuid) to service_role;

-- The switch on the Account page. Setting it to what it already is adds nothing.
create function public.set_offers(p_agreed boolean, p_wording text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in.';
  end if;
  if public.wants_offers(auth.uid()) is distinct from p_agreed then
    insert into public.offer_choices (user_id, agreed, place, wording) values (auth.uid(), p_agreed, 'settings', p_wording);
  end if;
end $$;
revoke execute on function public.set_offers(boolean, text) from public, anon;
grant execute on function public.set_offers(boolean, text) to authenticated;

-- The tick box at sign-up. It comes with the new login, because there may be
-- nobody signed in until they open the email we send. Only read once, as the
-- login is made: people can edit this part of their login later.
create function public.offers_at_sign_up()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  words text := left(new.raw_user_meta_data ->> 'offers_wording', 300);
begin
  if length(words) > 0 then
    insert into public.offer_choices (user_id, agreed, place, wording) values (new.id, true, 'sign-up', words);
  end if;
  return new;
end $$;
revoke execute on function public.offers_at_sign_up() from public, anon, authenticated;
create trigger offers_at_sign_up after insert on auth.users
  for each row execute function public.offers_at_sign_up();
