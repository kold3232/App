-- Photos sent in a chat are for the two people in it, and admins.
-- Job 3 is between Ana and the plumber.
create function test.photo(job text, sender text, bucket text default 'chat-photos') returns text language sql as
  $$ select format('insert into storage.objects (bucket_id, name) values (%L, %L)', bucket, 'e0000000-0000-0000-0000-00000000000' || job || '/' || test.who(sender) || '/1.jpg') $$;

select test.ok('the store is private', (select not public from storage.buckets where id = 'chat-photos'));
select test.login('ana');
insert into storage.objects (bucket_id, name) values ('chat-photos', 'e0000000-0000-0000-0000-000000000003/' || test.who('ana') || '/1.jpg');
select test.ok('a customer can send a photo', (select count(*) = 1 from storage.objects where bucket_id = 'chat-photos'));
select test.refused('but not in somebody else''s name', test.photo('3', 'plumber'));
select test.login('plumber');
select test.ok('the business can see it', (select count(*) = 1 from storage.objects where bucket_id = 'chat-photos'));
insert into storage.objects (bucket_id, name) values ('chat-photos', 'e0000000-0000-0000-0000-000000000003/' || test.who('plumber') || '/1.jpg');
select test.ok('and send one back', (select count(*) = 2 from storage.objects where bucket_id = 'chat-photos'));
select test.refused('nobody can delete one from the app', $$delete from storage.objects where bucket_id = 'chat-photos'$$);
select test.login('ben');
select test.ok('another customer cannot see them', not exists (select 1 from storage.objects where bucket_id = 'chat-photos'));
select test.refused('or put one in their chat', test.photo('3', 'ben'));
select test.login('painter');
select test.ok('another business cannot see them', not exists (select 1 from storage.objects where bucket_id = 'chat-photos'));
select test.visitor();
select test.ok('a visitor cannot see them', not exists (select 1 from storage.objects where bucket_id = 'chat-photos'));
select test.refused('or add one', test.photo('3', 'ana'));
select test.login('admin');
select test.ok('an admin can see them', (select count(*) = 2 from storage.objects where bucket_id = 'chat-photos'));
