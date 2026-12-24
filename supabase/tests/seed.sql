-- A small RockServ to test against. It is here before the migrations run, so
-- a change that only works on an empty database gets caught.
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'ana@test'),
  ('a0000000-0000-0000-0000-000000000002', 'ben@test'),
  ('b0000000-0000-0000-0000-000000000001', 'plumber@test'),
  ('b0000000-0000-0000-0000-000000000002', 'painter@test'),
  ('b0000000-0000-0000-0000-000000000003', 'waiting@test'),
  ('c0000000-0000-0000-0000-000000000001', 'admin@test');

insert into public.customers (id, name, email, phone, address) values
  ('a0000000-0000-0000-0000-000000000001', 'Ana Test', 'ana@test', '54000001', '1 Test Road'),
  ('a0000000-0000-0000-0000-000000000002', 'Ben Test', 'ben@test', '54000002', '2 Test Road');
insert into public.businesses (id, name, email, phone, is_approved, application_status) values
  ('b0000000-0000-0000-0000-000000000001', 'Test Plumbing', 'plumber@test', '20000001', true, 'approved'),
  ('b0000000-0000-0000-0000-000000000002', 'Test Painting', 'painter@test', '20000002', true, 'approved'),
  ('b0000000-0000-0000-0000-000000000003', 'Still Waiting', 'waiting@test', '20000003', false, 'pending');
insert into public.admins (id) values ('c0000000-0000-0000-0000-000000000001');

insert into public.business_listings (id, business_id, name, category_ids) values
  ('d0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000001', 'Test Plumbing', '{plumbers}'),
  ('d0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000002', 'Test Painting', '{painters}'),
  ('d0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000003', 'Still Waiting', '{painters}');

-- One finished job with a review, one finished without, one still open.
insert into public.service_requests (id, listing_id, customer_id, company_name, category_name, type, customer_display_name, area, job_details) values
  ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Test Plumbing', 'Plumbers', 'quote', 'Ana T.', 'Town Centre', 'Leaking tap'),
  ('e0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Test Plumbing', 'Plumbers', 'quote', 'Ana T.', 'Town Centre', 'Blocked sink'),
  ('e0000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Test Plumbing', 'Plumbers', 'quote', 'Ana T.', 'Town Centre', 'New boiler');
insert into public.service_request_contacts (request_id, customer_name, phone, address)
  select id, 'Ana Test', '54000001', '1 Test Road' from public.service_requests;
alter table public.service_requests disable trigger user;
update public.service_requests set status = 'completed', quoted_amount = 100, quote_accepted = true, job_value = 100, commission = 10
  where id in ('e0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000002');
alter table public.service_requests enable trigger user;
insert into public.reviews (request_id, listing_id, customer_id, rating, comment) values
  ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 5, 'Quick');
