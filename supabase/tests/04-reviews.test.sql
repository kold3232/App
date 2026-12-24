-- Reviews come from finished jobs, once each, from the person who had the job.
select test.login('ana');
select test.refused('a job that is not finished cannot be reviewed',
  $$insert into public.reviews (request_id, listing_id, customer_id, rating) values ('e0000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000001', test.who('ana'), 1)$$);
select test.refused('a finished job cannot be used to review a different business',
  $$insert into public.reviews (request_id, listing_id, customer_id, rating) values ('e0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000002', test.who('ana'), 1)$$);
select test.refused('nobody can review the same job twice',
  $$insert into public.reviews (request_id, listing_id, customer_id, rating) values ('e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', test.who('ana'), 1)$$);

select test.login('ben');
select test.refused('somebody else cannot review your job',
  $$insert into public.reviews (request_id, listing_id, customer_id, rating) values ('e0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', test.who('ben'), 1)$$);

select test.login('ana');
insert into public.reviews (request_id, listing_id, customer_id, rating) values ('e0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', test.who('ana'), 4);
select test.ok('a finished job can be reviewed', exists (select 1 from public.reviews where request_id = 'e0000000-0000-0000-0000-000000000002'));
select test.ok('the review that was already there is still there', exists (select 1 from public.reviews where comment = 'Quick'));
