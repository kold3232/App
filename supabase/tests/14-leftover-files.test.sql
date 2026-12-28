-- Which files get deleted, and just as much, which do not.
create function test.put(b text, p text, age interval default '2 days') returns void language sql security definer as
  $$ insert into storage.objects (bucket_id, name, created_at) values (b, p, now() - age) $$;
create function test.url(p text) returns text language sql as
  $$ select 'https://x.supabase.co/storage/v1/object/public/business-media/' || p || '?v=1' $$;
create function test.goes(p text) returns boolean language sql security definer as
  $$ select exists (select 1 from public.files_to_tidy(1000) where path like '%' || p) $$;
create function test.pl(p text) returns text language sql as $$ select 'b0000000-0000-0000-0000-000000000001/' || p $$;

-- The plumber: a cover, a gallery photo, a chat photo and two documents, one removed again
select test.put('business-media', test.pl('d0000000-0000-0000-0000-000000000001/cover.jpg'));
update public.business_listings set cover_photo_url = test.url(test.pl('d0000000-0000-0000-0000-000000000001/cover.jpg')) where id = 'd0000000-0000-0000-0000-000000000001';
select test.put('business-media', test.pl('d0000000-0000-0000-0000-000000000001/gallery/1.jpg'));
insert into public.business_gallery_images (listing_id, image_url, storage_path) values ('d0000000-0000-0000-0000-000000000001', test.url(test.pl('d0000000-0000-0000-0000-000000000001/gallery/1.jpg')), test.pl('d0000000-0000-0000-0000-000000000001/gallery/1.jpg'));
select test.put('business-media', test.pl('chat/e0000000-0000-0000-0000-000000000001/1.jpg'));
insert into public.chat_messages (request_id, sender, kind, image_uri) values ('e0000000-0000-0000-0000-000000000001', 'business', 'image', test.url(test.pl('chat/e0000000-0000-0000-0000-000000000001/1.jpg')));
select test.put('business-documents', test.pl('100-passport.jpg'));
insert into public.business_documents (business_id, kind, file_path) values (test.who('plumber'), 'identity', test.pl('100-passport.jpg'));
select test.put('business-documents', test.pl('101-withdrawn.jpg'));
select test.put('business-documents', test.pl('102-uploading-now.jpg'), '5 seconds');
-- An admin added the painter's cover, so it is in the admin's folder
select test.put('business-media', 'c0000000-0000-0000-0000-000000000001/d0000000-0000-0000-0000-000000000002/cover.jpg');
update public.business_listings set cover_photo_url = test.url('c0000000-0000-0000-0000-000000000001/d0000000-0000-0000-0000-000000000002/cover.jpg') where id = 'd0000000-0000-0000-0000-000000000002';
-- Left behind long ago, and things that are nobody's folder
select test.put('business-documents', 'b0000000-0000-0000-0000-0000000000ff/1-old-id.jpg');
select test.put('business-media', 'b0000000-0000-0000-0000-0000000000ff/chat/e0000000-0000-0000-0000-0000000000ff/1.jpg');
select test.put('business-media', 'logo.png');
select test.put('something-else', 'b0000000-0000-0000-0000-0000000000ff/file.jpg');

select test.ok('nothing in use is touched', not test.goes('cover.jpg') and not test.goes('gallery/1.jpg') and not test.goes('100-passport.jpg') and not test.goes('000000000001/1.jpg'));
select test.ok('a document the business removed goes', test.goes('101-withdrawn.jpg'));
select test.ok('one still being uploaded does not', not test.goes('102-uploading-now.jpg'));
select test.ok('files from accounts deleted before go', test.goes('1-old-id.jpg') and test.goes('0000000000ff/1.jpg'));
select test.ok('anything the app did not make is left alone', not test.goes('logo.png') and not test.goes('file.jpg'));

select test.server();
update public.service_requests set status = 'declined' where id = 'e0000000-0000-0000-0000-000000000003';
update public.service_requests set commission_paid = true;
select test.login('plumber');
select public.delete_my_account();
reset role;
select test.ok('deleting the account sends the ID, cover and gallery', test.goes('100-passport.jpg') and test.goes('102-uploading-now.jpg') and test.goes(test.pl('d0000000-0000-0000-0000-000000000001/cover.jpg')) and test.goes('gallery/1.jpg'));
select test.ok('the chat keeps its photo', not test.goes('chat/e0000000-0000-0000-0000-000000000001/1.jpg'));

delete from auth.users where id = test.who('admin');
select test.ok('an admin leaving does not take a live listing''s photo', not test.goes('d0000000-0000-0000-0000-000000000002/cover.jpg'));
select test.login('painter');
delete from public.business_listings where id = 'd0000000-0000-0000-0000-000000000002';
reset role;
select test.ok('deleting that listing does', test.goes('d0000000-0000-0000-0000-000000000002/cover.jpg'));

select test.login('ana');
select test.refused('nobody can list these from the app', 'select * from public.files_to_tidy()');
reset role;
set local role supabase_read_only_user;
select count(*) from public.files_to_tidy(1000);
reset role;
select test.ok('the health check can count them', has_function_privilege('supabase_read_only_user', 'public.files_to_tidy(int)', 'execute'));
select test.ok('the timer is on', exists (select 1 from cron.job where jobname = 'tidy-files' and active));
