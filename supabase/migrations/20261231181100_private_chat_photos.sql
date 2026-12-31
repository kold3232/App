-- Photos sent in a chat, in a store of their own that is not public. A photo
-- opens through a link the app asks for, and the link stops working after an
-- hour. Files are kept as {job}/{who sent it}/{when}.jpg.
--
-- Older versions of the app keep using the public store, and the app still
-- shows those photos.
insert into storage.buckets (id, name, public) values ('chat-photos', 'chat-photos', false)
on conflict (id) do nothing;

-- The customer on the job and the business it was sent to.
create or replace function public.is_in_chat(p_job text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.service_requests r
     where r.id::text = p_job
       and (r.customer_id = auth.uid()
         or exists (select 1 from public.business_listings l where l.id = r.listing_id and l.business_id = auth.uid()))
  );
$$;
revoke all on function public.is_in_chat(text) from public, anon;
grant execute on function public.is_in_chat(text) to authenticated;

create policy "People in a chat can see its photos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'chat-photos'
    and (public.is_in_chat((storage.foldername(name))[1])
      or exists (select 1 from public.admins a where a.id = auth.uid()))
  );
create policy "People in a chat can add photos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat-photos'
    and (storage.foldername(name))[2] = auth.uid()::text
    and public.is_in_chat((storage.foldername(name))[1])
  );
