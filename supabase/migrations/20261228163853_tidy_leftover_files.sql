-- Files that should have gone and did not.
--
-- Deleting an account, a listing or a document removed the record but left the
-- file: photos, and the insurance papers and ID a business had uploaded. They
-- can only be deleted through Supabase's file service, not from here, so this
-- decides which ones have to go and the tidy-files function deletes them once
-- an hour. That also clears the ones left behind before today.
--
-- A file goes only if nothing uses it any more, and what it was for is gone:
--   * the person whose folder it is in has deleted their account
--   * the listing it belongs to was deleted
--   * it is a document whose record was removed
-- Photos in a chat stay, because the chat belongs to the other side too. So do
-- photos an admin added to somebody's listing, which are in the admin's folder.
create or replace function public.files_to_tidy(p_limit int default 500)
returns table (bucket text, path text)
language sql
stable
security definer
set search_path = public
as $$
  select o.bucket_id, o.name
    from storage.objects o
   cross join lateral (select split_part(o.name, '/', 1) as owner, split_part(o.name, '/', 2) as inside) f
   cross join lateral (
     select not exists (select 1 from auth.users u where u.id::text = f.owner) as owner_gone
   ) g
   where o.bucket_id in ('business-media', 'business-documents')
     -- Every file the app makes is in a folder named after a person. Leave
     -- anything else alone, and everything if there is nobody to compare with.
     and f.owner ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
     and exists (select 1 from auth.users)
     and case o.bucket_id
       when 'business-documents' then
         not exists (select 1 from public.business_documents d where d.file_path = o.name)
         -- The file arrives a moment before its record does.
         and (g.owner_gone or o.created_at < now() - interval '1 day')
       else
         not exists (select 1 from public.business_listings l where l.closed_at is null and position(o.name in l.cover_photo_url) > 0)
         and not exists (select 1 from public.business_gallery_images i where i.storage_path = o.name or position(o.name in i.image_url) > 0)
         and not exists (select 1 from public.chat_messages m where position(o.name in m.image_uri) > 0)
         and (g.owner_gone
           or (f.inside ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
             and not exists (select 1 from public.business_listings l where l.id::text = f.inside and l.closed_at is null)))
     end
   order by o.created_at
   limit least(greatest(p_limit, 0), 1000);
$$;
revoke all on function public.files_to_tidy(int) from public, anon, authenticated;
grant execute on function public.files_to_tidy(int) to service_role;

insert into private.timer_keys (name) values ('tidy-files') on conflict (name) do nothing;
select cron.schedule(
  'tidy-files',
  '47 * * * *',
  $timer$
  select net.http_post(
    url := 'https://fdrzrngfvwavutmdluud.supabase.co/functions/v1/tidy-files',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-timer-key', (select key from private.timer_keys where name = 'tidy-files')
    ),
    body := '{}'::jsonb
  );
  $timer$
);
