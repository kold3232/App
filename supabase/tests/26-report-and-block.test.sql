-- Report and block in chat. Ana's jobs with the plumber: e...3 is still open.
create function test.say(who text, job text default 'e0000000-0000-0000-0000-000000000003') returns text language sql as $$
  select format('insert into public.chat_messages (request_id, sender, kind, text) values (%L, %L, ''text'', ''Hello'')', job, who) $$;
create function test.ask(listing text, customer text) returns text language sql as $$
  select format('insert into public.service_requests (listing_id, customer_id, company_name, category_name, type, customer_display_name, area, job_details) values (%L, %L, ''T'', ''T'', ''quote'', ''T.'', ''TC'', ''Hi'')', listing, test.who(customer)) $$;
grant execute on all functions in schema test to anon, authenticated, service_role;
select test.server();
insert into public.chat_messages (id, request_id, sender, kind, amount, deposit_amount) values
  ('aa000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000003', 'business', 'quote', 400, 100);
select public.record_quote_acceptance('aa000000-0000-0000-0000-000000000001', test.who('ana'), 'x', '{x}');

-- Reporting
select test.login('ben');
select test.refused('a stranger cannot report a chat', $$select public.report_chat('e0000000-0000-0000-0000-000000000003', 'Spam', '')$$);
select test.refused('or block in it', $$select public.block_chat('e0000000-0000-0000-0000-000000000003')$$);
select test.login('ana');
select test.refused('a report needs a reason', $$select public.report_chat('e0000000-0000-0000-0000-000000000003', ' ', '')$$);
select public.report_chat('e0000000-0000-0000-0000-000000000003', 'Rude or abusive', 'Swore at me');
select test.refused('the same chat is reported once at a time', $$select public.report_chat('e0000000-0000-0000-0000-000000000003', 'Spam', '')$$);
select test.ok('the customer does not see the team''s list', not exists (select 1 from public.admin_alerts));
select test.login('plumber');
select public.report_chat('e0000000-0000-0000-0000-000000000003', 'Spam', '');
select test.login('admin');
select test.ok('an admin gets both, with the case number and what was said', (select count(*) = 2 and bool_and(a.body like '%#' || r.case_number || ':%') and bool_or(a.body like '%Swore at me')
  from public.admin_alerts a join public.service_requests r on r.id = a.request_id where a.key like 'chat-report:%'));
update public.admin_alerts set resolved_at = now() where key like 'chat-report:customer:%';
select test.login('ana');
select public.report_chat('e0000000-0000-0000-0000-000000000003', 'Spam', '');
select test.ok('and it can be reported again once that is dealt with', true);

-- The customer blocks the business
select public.block_chat('e0000000-0000-0000-0000-000000000003');
select test.ok('the customer sees it is their block', public.chat_block('e0000000-0000-0000-0000-000000000003') = 'me');
select test.refused('and cannot message until they unblock', test.say('customer'));
select test.refused('or ask that business for something new', test.ask('d0000000-0000-0000-0000-000000000001', 'ana'));
select test.refused('nobody writes the list of blocks themselves', $$insert into public.chat_blocks (customer_id, business_id, blocked_by) values (test.who('ben'), test.who('plumber'), 'business')$$);
select test.login('plumber');
select test.ok('the business sees it was not theirs', public.chat_block('e0000000-0000-0000-0000-000000000003') = 'them');
select test.refused('the business cannot message', test.say('business'));
select test.refused('in any of their chats', test.say('business', 'e0000000-0000-0000-0000-000000000001'));
select test.refused('or send a quote', $$insert into public.chat_messages (request_id, sender, kind, amount) values ('e0000000-0000-0000-0000-000000000003', 'business', 'quote', 50)$$);
select public.unblock_chat('e0000000-0000-0000-0000-000000000003');
select test.ok('or take the block off', public.chat_block('e0000000-0000-0000-0000-000000000003') = 'them');
select test.login('ben');
select test.ok('nobody else can tell', public.chat_block('e0000000-0000-0000-0000-000000000003') is null and not exists (select 1 from public.chat_blocks));
select test.server();
select test.ok('a quote waiting for its deposit is called off', public.book_quote_acceptance((select id from public.quote_acceptances)) = 'void');
select test.login('admin');
select test.ok('an admin is told', (select count(*) = 1 from public.admin_alerts where key like 'chat-block:customer:%' and body like '%No jobs are booked%'));

-- Both ways round, and unblocking
select test.login('plumber');
select public.block_chat('e0000000-0000-0000-0000-000000000003');
select test.login('ana');
select public.unblock_chat('e0000000-0000-0000-0000-000000000003');
select test.ok('unblocking leaves the other side''s block on', public.chat_block('e0000000-0000-0000-0000-000000000003') = 'them');
select test.refused('a customer the business blocked cannot message', test.say('customer'));
select test.refused('or send a new request', test.ask('d0000000-0000-0000-0000-000000000001', 'ana'));
do $$ begin execute test.ask('d0000000-0000-0000-0000-000000000002', 'ana'); end $$;
select test.ok('but can ask another business', true);
select test.login('ben');
do $$ begin execute test.ask('d0000000-0000-0000-0000-000000000001', 'ben'); end $$;
select test.ok('and other customers are not affected', true);
select test.login('plumber');
select public.unblock_chat('e0000000-0000-0000-0000-000000000003');
do $$ begin execute test.say('business'); end $$;
select test.ok('with both off, they can talk again', public.chat_block('e0000000-0000-0000-0000-000000000003') is null);

-- A booked job
select test.server();
update public.service_requests set status = 'accepted', quote_accepted = true, quoted_amount = 80 where id = 'e0000000-0000-0000-0000-000000000003';
select test.login('admin');
update public.admin_alerts set resolved_at = now();
select test.login('plumber');
select public.block_chat('e0000000-0000-0000-0000-000000000003');
select test.ok('a booked job stays booked', (select status = 'accepted' and quote_accepted from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));
update public.service_requests set status = 'completed', job_value = 80 where id = 'e0000000-0000-0000-0000-000000000003';
select test.ok('and can still be finished', (select status = 'completed' from public.service_requests where id = 'e0000000-0000-0000-0000-000000000003'));
select test.login('admin');
select test.ok('and the admin is told which job it is', (select body like '%Still booked between them: case #%' from public.admin_alerts where resolved_at is null and key like 'chat-block:business:%'));
