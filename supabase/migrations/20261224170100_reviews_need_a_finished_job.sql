-- A review has to point at the reviewer's own job, with that business, and the
-- job has to be finished. The app already hides the button; this is what stops
-- somebody going round the app.
drop policy if exists "Customers can create their own reviews" on public.reviews;
create policy "Customers can create their own reviews"
  on public.reviews for insert
  with check (
    auth.uid() = customer_id
    and exists (
      select 1 from public.service_requests r
      where r.id = reviews.request_id
        and r.customer_id = auth.uid()
        and r.listing_id = reviews.listing_id
        and r.status = 'completed'
    )
  );

-- One review per job. If the live data already has two for the same job this
-- stops here and nothing above is applied either, rather than quietly deleting
-- something a customer wrote.
do $$
declare
  twice int;
begin
  select count(*) into twice from (
    select 1 from public.reviews group by request_id having count(*) > 1
  ) d;
  if twice > 0 then
    raise exception '% job(s) already have more than one review. Remove the extras, then run this again.', twice;
  end if;
end $$;

create unique index if not exists reviews_one_per_request_idx on public.reviews (request_id);
