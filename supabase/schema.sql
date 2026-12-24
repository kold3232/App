-- Gib Trades — customer accounts slice
-- Run this in the Supabase SQL editor (Project → SQL Editor → New query)

create table if not exists public.customers (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  email text not null,
  phone text not null,
  address text not null,
  created_at timestamptz not null default now()
);

alter table public.customers enable row level security;

create policy "Customers can view their own profile"
  on public.customers for select
  using (auth.uid() = id);

create policy "Customers can create their own profile"
  on public.customers for insert
  with check (auth.uid() = id);

create policy "Customers can update their own profile"
  on public.customers for update
  using (auth.uid() = id);

-- Gib Trades — business accounts slice

create table if not exists public.businesses (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  email text not null,
  phone text not null,
  created_at timestamptz not null default now()
);

alter table public.businesses enable row level security;

create policy "Businesses can view their own account"
  on public.businesses for select
  using (auth.uid() = id);

create policy "Businesses can create their own account"
  on public.businesses for insert
  with check (auth.uid() = id);

create policy "Businesses can update their own account"
  on public.businesses for update
  using (auth.uid() = id);

-- Gib Trades — marketplace slice (real listings, requests, chat, reviews)

alter table public.businesses
  add column if not exists category_ids text[] not null default '{}',
  add column if not exists tagline text not null default '',
  add column if not exists description text not null default '',
  add column if not exists price_range text not null default '££',
  add column if not exists services text[] not null default '{}',
  add column if not exists available_now boolean not null default false,
  add column if not exists tier text not null default 'standard',
  add column if not exists is_approved boolean not null default true;

create policy "Anyone can view approved businesses"
  on public.businesses for select
  using (is_approved = true);

create table if not exists public.service_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  company_name text not null,
  category_name text not null,
  type text not null,
  customer_name text not null,
  phone text not null,
  address text not null,
  job_details text not null default '',
  preferred_date text not null default '',
  scheduled_slot text not null default '',
  status text not null default 'pending',
  job_value numeric,
  commission numeric,
  customer_confirmed boolean not null default false,
  quoted_amount numeric,
  quote_accepted boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.service_requests enable row level security;

create policy "Customers can view their own requests"
  on public.service_requests for select
  using (auth.uid() = customer_id);

create policy "Businesses can view requests addressed to them"
  on public.service_requests for select
  using (auth.uid() = business_id);

create policy "Customers can create requests"
  on public.service_requests for insert
  with check (auth.uid() = customer_id);

create policy "Customers can update their own requests"
  on public.service_requests for update
  using (auth.uid() = customer_id);

create policy "Businesses can update requests addressed to them"
  on public.service_requests for update
  using (auth.uid() = business_id);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.service_requests (id) on delete cascade,
  sender text not null,
  kind text not null,
  text text,
  amount numeric,
  image_uri text,
  created_at timestamptz not null default now()
);

alter table public.chat_messages enable row level security;

create policy "Participants can view chat messages"
  on public.chat_messages for select
  using (
    exists (
      select 1 from public.service_requests r
      where r.id = chat_messages.request_id
        and (r.customer_id = auth.uid() or r.business_id = auth.uid())
    )
  );

create policy "Participants can send chat messages"
  on public.chat_messages for insert
  with check (
    exists (
      select 1 from public.service_requests r
      where r.id = chat_messages.request_id
        and (r.customer_id = auth.uid() or r.business_id = auth.uid())
    )
  );

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.service_requests (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  rating int not null,
  comment text not null default '',
  created_at timestamptz not null default now()
);

alter table public.reviews enable row level security;

create policy "Anyone can view reviews"
  on public.reviews for select
  using (true);

create policy "Customers can create their own reviews"
  on public.reviews for insert
  with check (auth.uid() = customer_id);

-- Gib Trades — admin approval slice
-- Businesses are no longer public the moment they sign up: is_approved now
-- defaults to false, and admin has to explicitly approve. There is no
-- self-signup for admins — rows only ever get added to public.admins by
-- hand in the SQL editor (see bootstrap instructions).

create table if not exists public.admins (
  id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;

create policy "Admins can view their own admin row"
  on public.admins for select
  using (auth.uid() = id);

alter table public.businesses
  add column if not exists application_status text not null default 'pending',
  add column if not exists business_status text not null default 'active',
  add column if not exists rejection_reason text not null default '';

alter table public.businesses alter column is_approved set default false;

drop policy if exists "Anyone can view approved businesses" on public.businesses;
create policy "Anyone can view approved businesses"
  on public.businesses for select
  using (is_approved = true and business_status = 'active');

create policy "Admins can view all businesses"
  on public.businesses for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

create policy "Admins can update any business"
  on public.businesses for update
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

alter table public.service_requests
  add column if not exists commission_paid boolean not null default false;

create policy "Admins can view all requests"
  on public.service_requests for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

create policy "Admins can update any request"
  on public.service_requests for update
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

create table if not exists public.business_flags (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  note text not null,
  created_at timestamptz not null default now()
);

alter table public.business_flags enable row level security;

create policy "Admins can view flags"
  on public.business_flags for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

create policy "Admins can create flags"
  on public.business_flags for insert
  with check (exists (select 1 from public.admins a where a.id = auth.uid()));

-- Gib Trades — cover photo + portfolio gallery slice

alter table public.businesses
  add column if not exists cover_photo_url text;

create table if not exists public.business_gallery_images (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  image_url text not null,
  storage_path text not null,
  created_at timestamptz not null default now()
);

alter table public.business_gallery_images enable row level security;

create policy "Anyone can view gallery images of visible businesses"
  on public.business_gallery_images for select
  using (
    exists (
      select 1 from public.businesses b
      where b.id = business_gallery_images.business_id
        and b.is_approved = true
        and b.business_status = 'active'
    )
  );

create policy "Businesses can view their own gallery images"
  on public.business_gallery_images for select
  using (auth.uid() = business_id);

create policy "Businesses can add their own gallery images"
  on public.business_gallery_images for insert
  with check (auth.uid() = business_id);

create policy "Businesses can delete their own gallery images"
  on public.business_gallery_images for delete
  using (auth.uid() = business_id);

-- Storage bucket for cover photos + gallery images. Files are stored under
-- {businessId}/... so the folder name itself enforces per-business write
-- access — a business can only ever write inside its own folder.
insert into storage.buckets (id, name, public)
values ('business-media', 'business-media', true)
on conflict (id) do nothing;

create policy "Business media is publicly readable"
  on storage.objects for select
  using (bucket_id = 'business-media');

create policy "Businesses can upload their own media"
  on storage.objects for insert
  with check (bucket_id = 'business-media' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Businesses can update their own media"
  on storage.objects for update
  using (bucket_id = 'business-media' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Businesses can delete their own media"
  on storage.objects for delete
  using (bucket_id = 'business-media' and (storage.foldername(name))[1] = auth.uid()::text);

-- Gib Trades — multi-listing slice
-- A business account can now own several public listings (different trades,
-- different shopfronts, etc). Listing-facing fields move off `businesses`
-- (which becomes purely the login/account/subscription record) onto a new
-- `business_listings` table. Every existing business gets exactly one
-- migrated listing that reuses the business's own id as the listing id, so
-- every existing service_request/review/gallery-image foreign key keeps
-- pointing at the right row with no data rewrite needed.

create table if not exists public.business_listings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  phone text not null default '',
  category_ids text[] not null default '{}',
  tagline text not null default '',
  description text not null default '',
  price_range text not null default '££',
  services jsonb not null default '[]',
  available_now boolean not null default false,
  cover_photo_url text,
  created_at timestamptz not null default now()
);

insert into public.business_listings
  (id, business_id, name, phone, category_ids, tagline, description, price_range, services, available_now, cover_photo_url, created_at)
select
  id,
  id,
  name,
  phone,
  category_ids,
  tagline,
  description,
  price_range,
  (select coalesce(jsonb_agg(jsonb_build_object('name', s, 'priceFrom', null)), '[]'::jsonb) from unnest(services) as s),
  available_now,
  cover_photo_url,
  created_at
from public.businesses
on conflict (id) do nothing;

alter table public.businesses
  drop column if exists category_ids,
  drop column if exists tagline,
  drop column if exists description,
  drop column if exists price_range,
  drop column if exists services,
  drop column if exists available_now,
  drop column if exists cover_photo_url;

alter table public.business_listings enable row level security;

create policy "Anyone can view listings of approved businesses"
  on public.business_listings for select
  using (
    exists (
      select 1 from public.businesses b
      where b.id = business_listings.business_id
        and b.is_approved = true
        and b.business_status = 'active'
    )
  );

create policy "Businesses can view their own listings"
  on public.business_listings for select
  using (auth.uid() = business_id);

create policy "Businesses can create their own listings"
  on public.business_listings for insert
  with check (auth.uid() = business_id);

create policy "Businesses can update their own listings"
  on public.business_listings for update
  using (auth.uid() = business_id);

create policy "Businesses can delete their own listings"
  on public.business_listings for delete
  using (auth.uid() = business_id);

create policy "Admins can view all listings"
  on public.business_listings for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

-- service_requests, reviews and gallery images now point at a specific
-- listing rather than the business account directly.
alter table public.service_requests rename column business_id to listing_id;
alter table public.service_requests drop constraint if exists service_requests_business_id_fkey;
alter table public.service_requests
  add constraint service_requests_listing_id_fkey foreign key (listing_id) references public.business_listings (id) on delete cascade;

drop policy if exists "Businesses can view requests addressed to them" on public.service_requests;
create policy "Businesses can view requests addressed to them"
  on public.service_requests for select
  using (exists (select 1 from public.business_listings l where l.id = service_requests.listing_id and l.business_id = auth.uid()));

drop policy if exists "Businesses can update requests addressed to them" on public.service_requests;
create policy "Businesses can update requests addressed to them"
  on public.service_requests for update
  using (exists (select 1 from public.business_listings l where l.id = service_requests.listing_id and l.business_id = auth.uid()));

alter table public.reviews rename column business_id to listing_id;
alter table public.reviews drop constraint if exists reviews_business_id_fkey;
alter table public.reviews
  add constraint reviews_listing_id_fkey foreign key (listing_id) references public.business_listings (id) on delete cascade;

alter table public.business_gallery_images rename column business_id to listing_id;
alter table public.business_gallery_images drop constraint if exists business_gallery_images_business_id_fkey;
alter table public.business_gallery_images
  add constraint business_gallery_images_listing_id_fkey foreign key (listing_id) references public.business_listings (id) on delete cascade;

drop policy if exists "Anyone can view gallery images of visible businesses" on public.business_gallery_images;
create policy "Anyone can view gallery images of visible listings"
  on public.business_gallery_images for select
  using (
    exists (
      select 1 from public.business_listings l
      join public.businesses b on b.id = l.business_id
      where l.id = business_gallery_images.listing_id
        and b.is_approved = true
        and b.business_status = 'active'
    )
  );

drop policy if exists "Businesses can view their own gallery images" on public.business_gallery_images;
create policy "Businesses can view their own gallery images"
  on public.business_gallery_images for select
  using (exists (select 1 from public.business_listings l where l.id = business_gallery_images.listing_id and l.business_id = auth.uid()));

drop policy if exists "Businesses can add their own gallery images" on public.business_gallery_images;
create policy "Businesses can add their own gallery images"
  on public.business_gallery_images for insert
  with check (exists (select 1 from public.business_listings l where l.id = business_gallery_images.listing_id and l.business_id = auth.uid()));

drop policy if exists "Businesses can delete their own gallery images" on public.business_gallery_images;
create policy "Businesses can delete their own gallery images"
  on public.business_gallery_images for delete
  using (exists (select 1 from public.business_listings l where l.id = business_gallery_images.listing_id and l.business_id = auth.uid()));

-- Storage paths for a listing's media are now {businessId}/{listingId}/...
-- — the top-level folder is still the auth uid, so the existing per-business
-- storage policies above keep working unchanged.

-- Gib Trades — remove subscription tiers, flat commission, live listing updates
-- Subscriptions are gone: every business is on equal footing, no more
-- tier-gated features (availability indicator, rescheduling) and no more
-- per-tier commission rate. Commission is now computed in the app at
-- completion time (10% up to £500, 5% above), so the column simply goes away.
alter table public.businesses drop column if exists tier;

-- Realtime: a saved/edited listing, or a newly-approved business, now pushes
-- straight to browsing customers' apps instead of waiting for their next
-- manual refresh.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'business_listings'
  ) then
    alter publication supabase_realtime add table public.business_listings;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'businesses'
  ) then
    alter publication supabase_realtime add table public.businesses;
  end if;
end $$;

-- Gib Trades — commission payments (Stripe)
-- Businesses still get paid directly by customers for the job itself; this
-- only covers the platform's cut. A payment is created (status 'pending')
-- with a snapshot of exactly which completed jobs it covers, so a job that
-- completes mid-checkout can't accidentally get swept into someone else's
-- payment. Only the create-commission-checkout and stripe-webhook edge
-- functions (service role) ever write to these tables — app clients get
-- read-only access to their own rows via RLS.

create table if not exists public.commission_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  amount numeric(10, 2) not null,
  stripe_checkout_session_id text unique,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'expired')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create table if not exists public.commission_payment_items (
  payment_id uuid not null references public.commission_payments (id) on delete cascade,
  request_id uuid not null references public.service_requests (id) on delete cascade,
  primary key (payment_id, request_id)
);

alter table public.commission_payments enable row level security;
alter table public.commission_payment_items enable row level security;

create policy "Businesses can view their own commission payments"
  on public.commission_payments for select
  using (auth.uid() = business_id);

create policy "Admins can view all commission payments"
  on public.commission_payments for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

-- Gib Trades — fix chat_messages RLS for multi-listing businesses
-- These two policies still checked service_requests.business_id, which was
-- renamed to listing_id when business_listings was introduced (so it now
-- points at a business_listings.id, not the business's own auth uid). Every
-- business's first/migrated listing was backfilled to reuse the business's
-- own id, so that one listing's threads happened to still pass this check —
-- but any listing created since then has its own random id, so the business
-- could never see or send chat messages on those threads.
drop policy if exists "Participants can view chat messages" on public.chat_messages;
create policy "Participants can view chat messages"
  on public.chat_messages for select
  using (
    exists (
      select 1 from public.service_requests r
      join public.business_listings l on l.id = r.listing_id
      where r.id = chat_messages.request_id
        and (r.customer_id = auth.uid() or l.business_id = auth.uid())
    )
  );

drop policy if exists "Participants can send chat messages" on public.chat_messages;
create policy "Participants can send chat messages"
  on public.chat_messages for insert
  with check (
    exists (
      select 1 from public.service_requests r
      join public.business_listings l on l.id = r.listing_id
      where r.id = chat_messages.request_id
        and (r.customer_id = auth.uid() or l.business_id = auth.uid())
    )
  );

-- Gib Trades — admin chat oversight + human-friendly case numbers
-- Admins already have full read access to service_requests (see "Admins can
-- view all requests"); chat_messages was still participants-only, so admins
-- couldn't see either side of a dispute. Also adds a short sequential case
-- number so a customer/business has something readable to quote to support
-- instead of a UUID.
alter table public.service_requests
  add column if not exists case_number bigint generated always as identity;

create unique index if not exists service_requests_case_number_idx on public.service_requests (case_number);

drop policy if exists "Admins can view all chat messages" on public.chat_messages;
create policy "Admins can view all chat messages"
  on public.chat_messages for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

-- Gib Trades — indexes for foreign-key lookups
-- Every RLS policy and every app query filters/joins on these columns
-- (auth.uid() = customer_id, request_id = ..., listing_id in (...), etc).
-- Without an index Postgres sequentially scans the whole table to answer
-- them, and every one of those scans also runs once per row as part of RLS
-- policy evaluation. Cheap now, load-bearing once the tables have real rows.
create index if not exists service_requests_customer_id_idx on public.service_requests (customer_id);
create index if not exists service_requests_listing_id_idx on public.service_requests (listing_id);
create index if not exists service_requests_created_at_idx on public.service_requests (created_at desc);

create index if not exists chat_messages_request_id_idx on public.chat_messages (request_id);
create index if not exists chat_messages_created_at_idx on public.chat_messages (request_id, created_at);

create index if not exists reviews_request_id_idx on public.reviews (request_id);
create index if not exists reviews_listing_id_idx on public.reviews (listing_id);
create index if not exists reviews_customer_id_idx on public.reviews (customer_id);

create index if not exists business_listings_business_id_idx on public.business_listings (business_id);

create index if not exists business_gallery_images_listing_id_idx on public.business_gallery_images (listing_id);

create index if not exists business_flags_business_id_idx on public.business_flags (business_id);

create index if not exists commission_payments_business_id_idx on public.commission_payments (business_id);
create index if not exists commission_payment_items_request_id_idx on public.commission_payment_items (request_id);

-- Gib Trades — business-proposed categories
-- Categories themselves still ship with the app (data/categories.ts). This
-- table only covers trades a business asks for that aren't in that list.
-- Approved rows are merged into the category list at runtime and land in the
-- "Other" group, so admin approval publishes a category to every device
-- rather than only the one that approved it — the app previously kept
-- categories in per-device AsyncStorage, where an approval went nowhere.
create table if not exists public.proposed_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  proposed_by uuid references public.businesses (id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

alter table public.proposed_categories enable row level security;

-- Customers need to see approved categories to browse them at all, so the
-- read policy is deliberately open rather than limited to signed-in users.
create policy "Anyone can view approved categories"
  on public.proposed_categories for select
  using (status = 'approved');

create policy "Businesses can view their own proposals"
  on public.proposed_categories for select
  using (auth.uid() = proposed_by);

create policy "Businesses can propose categories"
  on public.proposed_categories for insert
  with check (auth.uid() = proposed_by);

create policy "Admins can view all proposed categories"
  on public.proposed_categories for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

create policy "Admins can review proposed categories"
  on public.proposed_categories for update
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

create index if not exists proposed_categories_status_idx on public.proposed_categories (status);
create index if not exists proposed_categories_proposed_by_idx on public.proposed_categories (proposed_by);

-- Realtime, so an approval reaches browsing customers without a restart.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'proposed_categories'
  ) then
    alter publication supabase_realtime add table public.proposed_categories;
  end if;
end $$;

-- Gib Trades — admin curation: listing order and category placement
-- Both of these have to live server-side for the same reason proposed
-- categories do: an admin reordering or re-grouping on their own device
-- would otherwise change nothing for anyone else.

-- Higher priority sorts first, ties fall back to rating. Default 0 leaves
-- every existing listing where it was until an admin actually intervenes.
alter table public.business_listings
  add column if not exists display_priority int not null default 0;

create index if not exists business_listings_display_priority_idx
  on public.business_listings (display_priority desc);

-- Admins could read every listing but not touch one, so reordering needs a
-- new policy rather than reusing the business-owns-its-listing rule.
create policy "Admins can update any listing"
  on public.business_listings for update
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

-- Categories ship inside the app (data/categories.ts). This table records
-- admin changes to them — which group a category sits in, and whether it is
-- live — keyed by the category slug. A null column means "leave as shipped",
-- so a row can override placement without touching status or vice versa.
create table if not exists public.category_overrides (
  slug text primary key,
  group_id text check (group_id in ('home', 'other', 'vehicle', 'events')),
  status text check (status in ('live', 'coming-soon')),
  updated_at timestamptz not null default now()
);

alter table public.category_overrides enable row level security;

-- Customers must see these to browse the categories in the right place, so
-- reads are open rather than restricted to signed-in users.
create policy "Anyone can view category overrides"
  on public.category_overrides for select
  using (true);

create policy "Admins can insert category overrides"
  on public.category_overrides for insert
  with check (exists (select 1 from public.admins a where a.id = auth.uid()));

create policy "Admins can update category overrides"
  on public.category_overrides for update
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'category_overrides'
  ) then
    alter publication supabase_realtime add table public.category_overrides;
  end if;
end $$;

-- RockServ — masked customer contact details (commission protection)
-- A business used to receive the customer's full name, phone number and exact
-- address the moment a request landed. That is everything needed to take the
-- job off the platform before RockServ has any record that it happened, and
-- hiding the fields in the app fixes nothing: a business holds a real session
-- token and can query any row RLS lets it read, whatever the app draws.
--
-- So the contact details move out of service_requests into their own table,
-- and that table's RLS only lets the business read a row once the customer has
-- accepted a quote in-app (or booked an instant job, which is an acceptance in
-- itself). Until then the business sees the job description and a general area.
--
-- This cannot stop a business asking for a phone number in chat — nothing can.
-- It closes the easy path and makes the harder one leave a trail.
--
-- NOTE: this drops columns that older builds still insert into. Every device
-- has to be on this build or newer; an older build's request will now fail.
create table if not exists public.service_request_contacts (
  request_id uuid primary key references public.service_requests (id) on delete cascade,
  customer_name text not null,
  phone text not null,
  address text not null,
  created_at timestamptz not null default now()
);

-- area: the general neighbourhood, safe to show before acceptance.
-- customer_display_name: "John S." rather than the full name. Gibraltar is
-- small enough that a full name is close to contact details on its own.
alter table public.service_requests
  add column if not exists area text not null default '',
  add column if not exists customer_display_name text not null default '',
  add column if not exists quote_accepted_at timestamptz;

-- Move existing rows across before the columns go. Guarded on the old columns
-- still existing so re-running this file after the drop is a no-op.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'service_requests' and column_name = 'phone'
  ) then
    insert into public.service_request_contacts (request_id, customer_name, phone, address)
    select id, customer_name, phone, address from public.service_requests
    on conflict (request_id) do nothing;

    update public.service_requests
      set customer_display_name = split_part(trim(customer_name), ' ', 1)
      where customer_display_name = '';
  end if;
end $$;

alter table public.service_requests
  drop column if exists phone,
  drop column if exists address,
  drop column if exists customer_name;

alter table public.service_request_contacts enable row level security;

create policy "Customers can view their own request contacts"
  on public.service_request_contacts for select
  using (exists (
    select 1 from public.service_requests r
    where r.id = service_request_contacts.request_id and r.customer_id = auth.uid()
  ));

create policy "Customers can attach contacts to their own requests"
  on public.service_request_contacts for insert
  with check (exists (
    select 1 from public.service_requests r
    where r.id = service_request_contacts.request_id and r.customer_id = auth.uid()
  ));

-- The whole point of the table. A business gets nothing back until the
-- customer has accepted a quote, or booked an instant job themselves.
-- Deliberately NOT unlocked by the business accepting the request or marking
-- it complete — either of those would let the business unlock on its own.
create policy "Businesses can view contacts once the customer has accepted"
  on public.service_request_contacts for select
  using (exists (
    select 1
    from public.service_requests r
    join public.business_listings l on l.id = r.listing_id
    where r.id = service_request_contacts.request_id
      and l.business_id = auth.uid()
      and (r.quote_accepted = true or r.type = 'instant')
  ));

create policy "Admins can view all request contacts"
  on public.service_request_contacts for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

-- No update or delete policy anywhere: once written, a contact row is fixed.

create index if not exists service_requests_quote_accepted_idx
  on public.service_requests (listing_id, quote_accepted);

-- RockServ — stop each side writing the other side's fields
-- "Businesses can update requests addressed to them" grants UPDATE on the
-- whole row, so a business could simply set quote_accepted = true on a request
-- it received and unlock the customer's contact details itself — which would
-- make the whole masking scheme decorative. Column privileges can't fix this:
-- customer and business are the same Postgres role (authenticated), so a GRANT
-- cannot tell them apart. A trigger can, because it sees auth.uid().
--
-- Fields are quietly reverted rather than raising, so a partial update that
-- happens to include a column stays a normal success for the caller.
create or replace function public.enforce_service_request_field_ownership()
returns trigger language plpgsql as $$
declare
  is_customer boolean;
  is_business boolean;
begin
  if exists (select 1 from public.admins a where a.id = auth.uid()) then
    return new;
  end if;

  is_customer := (auth.uid() = old.customer_id);
  is_business := exists (
    select 1 from public.business_listings l
    where l.id = old.listing_id and l.business_id = auth.uid()
  );

  -- Accepting a quote is what unlocks the contact details, so this is the
  -- line that matters most. The area and display name are the customer's to
  -- set too — a business must not be able to rewrite what it was shown.
  if not is_customer then
    new.customer_id := old.customer_id;
    new.quoted_amount := old.quoted_amount;
    new.quote_accepted := old.quote_accepted;
    new.quote_accepted_at := old.quote_accepted_at;
    new.customer_display_name := old.customer_display_name;
    new.area := old.area;
    -- A business may clear a confirmation when it re-completes a job, but
    -- must never be able to confirm on the customer's behalf.
    if new.customer_confirmed and not old.customer_confirmed then
      new.customer_confirmed := old.customer_confirmed;
    end if;
  end if;

  -- The other direction: job value drives commission, so a customer must not
  -- be able to zero it, mark it paid, or close the job off themselves.
  if not is_business then
    new.status := old.status;
    new.job_value := old.job_value;
    new.commission := old.commission;
    new.commission_paid := old.commission_paid;
    new.scheduled_slot := old.scheduled_slot;
  end if;

  return new;
end $$;

drop trigger if exists service_requests_field_ownership on public.service_requests;
create trigger service_requests_field_ownership
  before update on public.service_requests
  for each row execute function public.enforce_service_request_field_ownership();

-- A request always starts unquoted, unaccepted and unpaid, whatever the
-- client sends. Otherwise a customer could insert one pre-accepted and hand
-- over their contact details before the business has quoted anything.
create or replace function public.reset_service_request_progress()
returns trigger language plpgsql as $$
begin
  new.quoted_amount := null;
  new.quote_accepted := false;
  new.quote_accepted_at := null;
  new.customer_confirmed := false;
  new.job_value := null;
  new.commission := null;
  new.commission_paid := false;
  return new;
end $$;

drop trigger if exists service_requests_reset_progress on public.service_requests;
create trigger service_requests_reset_progress
  before insert on public.service_requests
  for each row execute function public.reset_service_request_progress();

-- RockServ — manager and employee accounts
-- Until now one login meant one business. Construction and cleaning firms have
-- staff, so a business account (the "manager") can now invite employees who
-- see only the jobs assigned to them: not other jobs, not each other, not
-- billing, not analytics. That restriction is enforced here rather than by
-- which screens the app draws, for the same reason the contact masking is.
--
-- Seats are granted by hand. A business asks, an admin decides how many (and
-- what to charge, off-platform), so there is no plan tier or price in here.
alter table public.businesses
  add column if not exists employee_seats int not null default 0;

create table if not exists public.employee_access_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  seats_approved int,
  admin_note text not null default '',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

alter table public.employee_access_requests enable row level security;

create policy "Businesses can view their own access requests"
  on public.employee_access_requests for select
  using (auth.uid() = business_id);

create policy "Businesses can ask for employee access"
  on public.employee_access_requests for insert
  with check (auth.uid() = business_id);

create policy "Admins can view all access requests"
  on public.employee_access_requests for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

create policy "Admins can review access requests"
  on public.employee_access_requests for update
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

create index if not exists employee_access_requests_status_idx
  on public.employee_access_requests (status, created_at desc);

-- invite_code is what an employee types after signing up. No email is sent —
-- see redeem_employee_invite below for why a code beats an emailed link here.
create table if not exists public.business_employees (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  name text not null,
  email text not null default '',
  phone text not null default '',
  invite_code text not null unique,
  status text not null default 'invited' check (status in ('invited', 'active', 'disabled')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);

alter table public.business_employees enable row level security;

-- The manager sees and manages their whole team.
create policy "Businesses can view their own employees"
  on public.business_employees for select
  using (auth.uid() = business_id);

create policy "Businesses can invite employees"
  on public.business_employees for insert
  with check (auth.uid() = business_id);

create policy "Businesses can update their own employees"
  on public.business_employees for update
  using (auth.uid() = business_id);

create policy "Businesses can remove their own employees"
  on public.business_employees for delete
  using (auth.uid() = business_id);

-- An employee sees their own row and nothing else — deliberately not the rest
-- of the team, which is why this is user_id and not business_id.
create policy "Employees can view their own record"
  on public.business_employees for select
  using (auth.uid() = user_id);

create policy "Admins can view all employees"
  on public.business_employees for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

create index if not exists business_employees_business_id_idx on public.business_employees (business_id);
create index if not exists business_employees_user_id_idx on public.business_employees (user_id);

-- Seats are checked here, not in the app: a manager holds a real token and
-- could otherwise insert past whatever the admin approved.
create or replace function public.enforce_employee_seat_limit()
returns trigger language plpgsql as $$
declare
  seats int;
  used int;
begin
  select employee_seats into seats from public.businesses where id = new.business_id;
  select count(*) into used from public.business_employees
    where business_id = new.business_id and status <> 'disabled';
  if used >= coalesce(seats, 0) then
    raise exception 'No employee seats left. Ask RockServ to approve more.'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists business_employees_seat_limit on public.business_employees;
create trigger business_employees_seat_limit
  before insert on public.business_employees
  for each row execute function public.enforce_employee_seat_limit();

-- Redeeming an invite has to be security definer: the employee has just
-- signed up and cannot yet see any row in business_employees, so they can't
-- look their own invite up to claim it. A code the manager hands over beats
-- an emailed link here — these are staff standing in the same yard, and an
-- emailed link needs mail infrastructure that can silently fail.
create or replace function public.redeem_employee_invite(code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  emp public.business_employees;
  seats int;
  used int;
begin
  if auth.uid() is null then
    raise exception 'You need to be signed in to accept an invite.';
  end if;

  select * into emp from public.business_employees
    where upper(invite_code) = upper(btrim(code))
      and status = 'invited'
      and user_id is null;
  if not found then
    raise exception 'That invite code is not valid, or it has already been used.';
  end if;

  select employee_seats into seats from public.businesses where id = emp.business_id;
  select count(*) into used from public.business_employees
    where business_id = emp.business_id and status = 'active';
  if used >= coalesce(seats, 0) then
    raise exception 'This business has used all of its approved employee seats.';
  end if;

  update public.business_employees
    set user_id = auth.uid(), status = 'active', accepted_at = now()
    where id = emp.id;
  return emp.id;
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.redeem_employee_invite(text) from public;
    grant execute on function public.redeem_employee_invite(text) to authenticated;
  end if;
end $$;

-- Assignment lives on the request itself: one job goes to one employee.
-- assignment_map_url is a plain Google Maps link the manager can override,
-- so a job can point at a site entrance rather than the billing address.
alter table public.service_requests
  add column if not exists assigned_employee_id uuid references public.business_employees (id) on delete set null,
  add column if not exists assignment_notes text not null default '',
  add column if not exists assignment_map_url text not null default '',
  add column if not exists assigned_at timestamptz,
  add column if not exists employee_done boolean not null default false,
  add column if not exists employee_done_at timestamptz;

create index if not exists service_requests_assigned_employee_idx
  on public.service_requests (assigned_employee_id);

create policy "Employees can view jobs assigned to them"
  on public.service_requests for select
  using (exists (
    select 1 from public.business_employees e
    where e.id = service_requests.assigned_employee_id
      and e.user_id = auth.uid()
      and e.status = 'active'
  ));

create policy "Employees can update jobs assigned to them"
  on public.service_requests for update
  using (exists (
    select 1 from public.business_employees e
    where e.id = service_requests.assigned_employee_id
      and e.user_id = auth.uid()
      and e.status = 'active'
  ));

-- An employee on site needs the address and a number to ring, but only for
-- their own job and only once it has unlocked for the business anyway.
create policy "Employees can view contacts for jobs assigned to them"
  on public.service_request_contacts for select
  using (exists (
    select 1
    from public.service_requests r
    join public.business_employees e on e.id = r.assigned_employee_id
    where r.id = service_request_contacts.request_id
      and e.user_id = auth.uid()
      and e.status = 'active'
      and (r.quote_accepted = true or r.type = 'instant')
  ));

-- Marking a job "Done" is an internal flag between employee and manager. The
-- manager still performs Mark Complete, which is what starts customer
-- confirmation and commission — so employee_done must not touch status.
create or replace function public.enforce_service_request_field_ownership()
returns trigger language plpgsql as $$
declare
  is_customer boolean;
  is_business boolean;
  is_employee boolean;
  wants_done boolean;
begin
  if exists (select 1 from public.admins a where a.id = auth.uid()) then
    return new;
  end if;

  is_customer := (auth.uid() = old.customer_id);
  is_business := exists (
    select 1 from public.business_listings l
    where l.id = old.listing_id and l.business_id = auth.uid()
  );
  is_employee := exists (
    select 1 from public.business_employees e
    where e.id = old.assigned_employee_id and e.user_id = auth.uid() and e.status = 'active'
  );

  -- An employee may move exactly one flag on their own job and nothing else.
  if is_employee and not is_business and not is_customer then
    wants_done := new.employee_done;
    new := old;
    new.employee_done := wants_done;
    new.employee_done_at := case
      when wants_done and not old.employee_done then now()
      when not wants_done then null
      else old.employee_done_at
    end;
    return new;
  end if;

  -- Accepting a quote is what unlocks the contact details, so this is the
  -- line that matters most. The area and display name are the customer's to
  -- set too — a business must not be able to rewrite what it was shown.
  if not is_customer then
    new.customer_id := old.customer_id;
    new.quoted_amount := old.quoted_amount;
    new.quote_accepted := old.quote_accepted;
    new.quote_accepted_at := old.quote_accepted_at;
    new.customer_display_name := old.customer_display_name;
    new.area := old.area;
    -- A business may clear a confirmation when it re-completes a job, but
    -- must never be able to confirm on the customer's behalf.
    if new.customer_confirmed and not old.customer_confirmed then
      new.customer_confirmed := old.customer_confirmed;
    end if;
  end if;

  -- The other direction: job value drives commission, so a customer must not
  -- be able to zero it, mark it paid, or close the job off themselves. Nor
  -- can they hand their own job to someone else's employee.
  if not is_business then
    new.status := old.status;
    new.job_value := old.job_value;
    new.commission := old.commission;
    new.commission_paid := old.commission_paid;
    new.scheduled_slot := old.scheduled_slot;
    new.assigned_employee_id := old.assigned_employee_id;
    new.assignment_notes := old.assignment_notes;
    new.assignment_map_url := old.assignment_map_url;
    new.assigned_at := old.assigned_at;
    new.employee_done := old.employee_done;
    new.employee_done_at := old.employee_done_at;
  end if;

  return new;
end $$;

-- A manager can only assign to their own staff — otherwise a business could
-- point a job at a rival's employee and hand them the customer's details.
create or replace function public.enforce_assignment_is_own_employee()
returns trigger language plpgsql as $$
declare
  owner uuid;
begin
  if new.assigned_employee_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.assigned_employee_id is not distinct from old.assigned_employee_id then
    return new;
  end if;
  select l.business_id into owner
    from public.business_listings l where l.id = new.listing_id;
  if not exists (
    select 1 from public.business_employees e
    where e.id = new.assigned_employee_id and e.business_id = owner and e.status = 'active'
  ) then
    raise exception 'That employee does not work for this business.'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists service_requests_assignment_owner on public.service_requests;
create trigger service_requests_assignment_owner
  before insert or update on public.service_requests
  for each row execute function public.enforce_assignment_is_own_employee();

-- RockServ — business calendar
-- The business's whole diary, not just RockServ work: accepted RockServ jobs
-- come from service_requests, and anything else the business is doing goes in
-- calendar_entries. Two sources rather than copying jobs into a second table,
-- so rescheduling a job can't leave a stale duplicate behind.
--
-- Privacy: there is deliberately NO admin select policy on calendar_entries.
-- We have no business reading who else a plumber works for. Admins only ever
-- see how many hours are blocked out, through admin_busy_summary below —
-- which is the leakage signal anyway. A row-level policy could not do this,
-- since RLS grants whole rows and the titles are the sensitive part.
alter table public.service_requests
  add column if not exists scheduled_for timestamptz;

create index if not exists service_requests_scheduled_for_idx
  on public.service_requests (listing_id, scheduled_for);

create table if not exists public.calendar_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  title text not null default '',
  notes text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint calendar_entries_ends_after_start check (ends_at > starts_at)
);

alter table public.calendar_entries enable row level security;

create policy "Businesses can view their own calendar"
  on public.calendar_entries for select
  using (auth.uid() = business_id);

create policy "Businesses can add to their own calendar"
  on public.calendar_entries for insert
  with check (auth.uid() = business_id);

create policy "Businesses can update their own calendar"
  on public.calendar_entries for update
  using (auth.uid() = business_id);

create policy "Businesses can delete from their own calendar"
  on public.calendar_entries for delete
  using (auth.uid() = business_id);

create index if not exists calendar_entries_business_starts_idx
  on public.calendar_entries (business_id, starts_at);

-- Hours blocked out against RockServ jobs actually completed. A business that
-- is always busy but rarely logs a completion is worth a call. It proves
-- nothing on its own — plenty of trades have private work that has nothing to
-- do with us — which is why this returns counts and not diary entries.
create or replace function public.admin_busy_summary(window_days int default 90)
returns table (business_id uuid, busy_hours numeric, entry_count bigint)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.admins a where a.id = auth.uid()) then
    raise exception 'Admins only.';
  end if;
  return query
    select c.business_id,
           round(sum(extract(epoch from (c.ends_at - c.starts_at)) / 3600.0)::numeric, 1) as busy_hours,
           count(*) as entry_count
      from public.calendar_entries c
     where c.starts_at >= now() - make_interval(days => window_days)
     group by c.business_id;
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.admin_busy_summary(int) from public;
    grant execute on function public.admin_busy_summary(int) to authenticated;
  end if;
end $$;

-- scheduled_for belongs to whoever runs the job, same as the other job-state
-- columns, so it is locked away from the customer alongside them.
create or replace function public.enforce_service_request_field_ownership()
returns trigger language plpgsql as $$
declare
  is_customer boolean;
  is_business boolean;
  is_employee boolean;
  wants_done boolean;
begin
  if exists (select 1 from public.admins a where a.id = auth.uid()) then
    return new;
  end if;

  is_customer := (auth.uid() = old.customer_id);
  is_business := exists (
    select 1 from public.business_listings l
    where l.id = old.listing_id and l.business_id = auth.uid()
  );
  is_employee := exists (
    select 1 from public.business_employees e
    where e.id = old.assigned_employee_id and e.user_id = auth.uid() and e.status = 'active'
  );

  -- An employee may move exactly one flag on their own job and nothing else.
  if is_employee and not is_business and not is_customer then
    wants_done := new.employee_done;
    new := old;
    new.employee_done := wants_done;
    new.employee_done_at := case
      when wants_done and not old.employee_done then now()
      when not wants_done then null
      else old.employee_done_at
    end;
    return new;
  end if;

  -- Accepting a quote is what unlocks the contact details, so this is the
  -- line that matters most. The area and display name are the customer's to
  -- set too — a business must not be able to rewrite what it was shown.
  if not is_customer then
    new.customer_id := old.customer_id;
    new.quoted_amount := old.quoted_amount;
    new.quote_accepted := old.quote_accepted;
    new.quote_accepted_at := old.quote_accepted_at;
    new.customer_display_name := old.customer_display_name;
    new.area := old.area;
    -- A business may clear a confirmation when it re-completes a job, but
    -- must never be able to confirm on the customer's behalf.
    if new.customer_confirmed and not old.customer_confirmed then
      new.customer_confirmed := old.customer_confirmed;
    end if;
  end if;

  -- The other direction: job value drives commission, so a customer must not
  -- be able to zero it, mark it paid, or close the job off themselves. Nor
  -- can they hand their own job to someone else's employee, or move it in the
  -- business's diary.
  if not is_business then
    new.status := old.status;
    new.job_value := old.job_value;
    new.commission := old.commission;
    new.commission_paid := old.commission_paid;
    new.scheduled_slot := old.scheduled_slot;
    new.scheduled_for := old.scheduled_for;
    new.assigned_employee_id := old.assigned_employee_id;
    new.assignment_notes := old.assignment_notes;
    new.assignment_map_url := old.assignment_map_url;
    new.assigned_at := old.assigned_at;
    new.employee_done := old.employee_done;
    new.employee_done_at := old.employee_done_at;
  end if;

  return new;
end $$;

-- RockServ — live chat
-- A message only appeared after closing and reopening the thread, because the
-- app read the list once on open and never heard about anything after that.
-- Postgres only broadcasts changes for tables in the realtime publication, so
-- the subscription in the app is inert until these two are added.
--
-- service_requests is here as well as chat_messages: accepting a quote changes
-- the request rather than sending a message, and both sides need to see that
-- land — the customer's "Accepted" pill, and the business's contact details
-- unlocking.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'service_requests'
  ) then
    alter publication supabase_realtime add table public.service_requests;
  end if;
end $$;

-- RockServ — keep contact details out of chat
-- Masking the customer's phone number until a quote is accepted achieves
-- nothing if either side can simply type it into the chat, so messages that
-- carry a number or a handle are rejected outright.
--
-- In the database rather than the app, for the usual reason: both parties hold
-- a real session token and can post to the API without going near our screen.
-- The app runs the same check first so the sender gets a civil explanation
-- instead of an error.
--
-- Deliberately narrow. It catches the obvious ("call me on 54001234",
-- "whatsapp me") and will not catch someone spelling a number out in words.
-- The point is to stop the casual route, not to win an arms race.
create or replace function public.looks_like_contact_details(body text)
returns boolean
language plpgsql
immutable
as $$
declare
  run text;
  digits text;
begin
  if body is null then
    return false;
  end if;

  -- Email addresses.
  if body ~* '[[:alnum:]._%%+-]+@[[:alnum:].-]+\.[a-z]{2,}' then
    return true;
  end if;

  -- Messaging apps and social handles, including "@someone".
  if body ~* '(whats\s*app|wapp|telegram|t\.me|wa\.me|signal|snapchat|instagram|insta\b|messenger|facebook|@[[:alnum:]._]{3,})' then
    return true;
  end if;

  -- Any run of digits and separators holding seven or more digits. Seven is
  -- the length of a local Gibraltar number, and it clears ordinary prices,
  -- measurements and dates: "1250", "3000 x 600mm" and "26/08" all stay.
  for run in select (regexp_matches(body, '[0-9][0-9[:space:]()+.-]{4,}[0-9]', 'g'))[1] loop
    digits := regexp_replace(run, '[^0-9]', '', 'g');
    if length(digits) >= 7 then
      return true;
    end if;
  end loop;

  return false;
end $$;

create or replace function public.reject_contact_details_in_chat()
returns trigger language plpgsql as $$
begin
  if new.kind = 'text' and public.looks_like_contact_details(new.text) then
    raise exception 'Phone numbers and contact handles cannot be sent in RockServ chat.'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists chat_messages_no_contact_details on public.chat_messages;
create trigger chat_messages_no_contact_details
  before insert or update on public.chat_messages
  for each row execute function public.reject_contact_details_in_chat();

-- RockServ — booking preferences
-- preferred_for is the customer's requested slot as a real timestamp. The
-- existing preferred_date is a display label with no year in it, so it could
-- never be turned back into a date the business could confirm in one tap.
alter table public.service_requests
  add column if not exists preferred_for timestamptz;

-- Live-slot booking is off unless a business asks for it. Most trades price a
-- job before committing to a time; fixed-length work like cleaning does not.
alter table public.business_listings
  add column if not exists live_booking_enabled boolean not null default false;

-- RockServ — account deletion
-- Apple requires an in-app route to delete an account for any app that lets
-- people create one, and specifically does not accept "email support to
-- delete" — which is all the privacy policy currently offers.
--
-- Deleting the auth.users row is what actually ends the account: every
-- profile table hangs off it by foreign key. That needs privileges the app's
-- anon key does not have, hence security definer — locked to auth.uid() so it
-- can only ever delete the caller's own account.
--
-- Completed jobs are deliberately kept. They are the other party's invoice
-- and commission record, and a customer closing their account should not
-- quietly erase a business's books. customer_id becomes null and the display
-- name becomes "Deleted user", so what survives is a transaction record with
-- no person attached. The contact row — the real name, phone and address —
-- is destroyed outright.
alter table public.service_requests
  alter column customer_id drop not null;

alter table public.service_requests
  drop constraint if exists service_requests_customer_id_fkey;

alter table public.service_requests
  add constraint service_requests_customer_id_fkey
  foreign key (customer_id) references public.customers (id) on delete set null;

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  owed numeric;
begin
  if uid is null then
    raise exception 'You need to be signed in to delete your account.';
  end if;

  -- Money first. Letting a business delete its way out of commission it owes
  -- would make the whole billing side voluntary.
  select coalesce(sum(r.commission), 0) into owed
    from public.service_requests r
    join public.business_listings l on l.id = r.listing_id
   where l.business_id = uid
     and r.status = 'completed'
     and r.commission_paid = false;
  if owed > 0 then
    raise exception 'There is still % owed in commission. Settle that first, then delete the account.',
      to_char(owed, 'FM£999999990.00');
  end if;

  -- Personal data goes now, while the rows are still reachable.
  delete from public.service_request_contacts c
   where exists (
     select 1 from public.service_requests r
     where r.id = c.request_id and r.customer_id = uid
   );

  update public.service_requests
     set customer_display_name = 'Deleted user', area = ''
   where customer_id = uid;

  -- Staff accounts: business_employees.user_id is already ON DELETE SET NULL,
  -- so the seat survives as an unclaimed invite rather than vanishing from
  -- the manager's team list mid-job.
  delete from public.customers where id = uid;
  delete from public.businesses where id = uid;

  -- Ends the login. Cascades through auth's own sessions and identities.
  delete from auth.users where id = uid;
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.delete_my_account() from public;
    grant execute on function public.delete_my_account() to authenticated;
  end if;
end $$;

-- RockServ — per-listing booking hours
-- The instant-booking screen was offering four hardcoded times on the next
-- four days, identical for every business. A listing now carries its own
-- working days, daily window and slot length, and the slots customers see are
-- generated from that.
alter table public.business_listings
  -- ISO day numbers: 1 = Monday ... 7 = Sunday.
  add column if not exists booking_days smallint[] not null default '{1,2,3,4,5}',
  -- Minutes from midnight, local time. 540 = 09:00, 1020 = 17:00.
  add column if not exists booking_start_minute int not null default 540,
  add column if not exists booking_end_minute int not null default 1020,
  add column if not exists booking_slot_minutes int not null default 60,
  -- How far ahead customers may book.
  add column if not exists booking_horizon_days int not null default 14;

alter table public.business_listings
  drop constraint if exists business_listings_booking_window_check;
alter table public.business_listings
  add constraint business_listings_booking_window_check
  check (booking_end_minute > booking_start_minute and booking_slot_minutes between 5 and 480);

-- Which slots are actually free.
--
-- Security definer because working it out means reading the business's own
-- calendar, which customers cannot see and should not: they learn that 11:00
-- is taken, never who by. It also filters against existing RockServ bookings,
-- so two customers cannot take the same slot.
create or replace function public.available_slots(p_listing_id uuid, p_days int default null)
returns table (slot_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  l record;
  d date;
  horizon int;
  step interval;
  day_start timestamptz;
  day_end timestamptz;
  t timestamptz;
begin
  select business_id, live_booking_enabled, booking_days, booking_start_minute,
         booking_end_minute, booking_slot_minutes, booking_horizon_days
    into l
    from public.business_listings
   where id = p_listing_id;

  if not found or not l.live_booking_enabled then
    return;
  end if;
  if l.booking_days is null or array_length(l.booking_days, 1) is null then
    return;
  end if;

  horizon := least(coalesce(p_days, l.booking_horizon_days), 60);
  step := make_interval(mins => l.booking_slot_minutes);

  for d in select generate_series(current_date, current_date + horizon, interval '1 day')::date loop
    if not (extract(isodow from d)::int = any(l.booking_days)) then
      continue;
    end if;

    -- Built from local wall-clock minutes so 10:00 stays 10:00 across the
    -- summer/winter clock change.
    day_start := (d::timestamp + make_interval(mins => l.booking_start_minute)) at time zone 'Europe/Gibraltar';
    day_end := (d::timestamp + make_interval(mins => l.booking_end_minute)) at time zone 'Europe/Gibraltar';

    t := day_start;
    while t + step <= day_end loop
      if t > now()
         and not exists (
           select 1 from public.service_requests r
            where r.listing_id = p_listing_id
              and r.scheduled_for is not null
              and r.status <> 'declined'
              and tstzrange(r.scheduled_for, r.scheduled_for + step) && tstzrange(t, t + step)
         )
         and not exists (
           select 1 from public.calendar_entries c
            where c.business_id = l.business_id
              and tstzrange(c.starts_at, c.ends_at) && tstzrange(t, t + step)
         )
      then
        slot_at := t;
        return next;
      end if;
      t := t + step;
    end loop;
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant execute on function public.available_slots(uuid, int) to authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant execute on function public.available_slots(uuid, int) to anon;
  end if;
end $$;

-- RockServ — business customers
-- A company booking a trade is common enough to matter and rare enough not to
-- justify a separate B2B mode, so a request simply carries an optional company
-- name instead.
--
-- The name itself goes in the contact table, not on the request: "Ocean
-- Village Marina Ltd" is a searchable, ringable identity, so showing it before
-- a quote is accepted would reopen exactly the hole the contact masking
-- closes. What the business sees up front is only that this is a company,
-- which is what changes how they price and invoice.
alter table public.service_requests
  add column if not exists is_business_customer boolean not null default false;

alter table public.service_request_contacts
  add column if not exists company_name text not null default '';

-- Whether the customer is a company is the customer's own declaration, so the
-- business must not be able to flip it — it changes what the business is
-- entitled to see about them.
create or replace function public.enforce_service_request_field_ownership()
returns trigger language plpgsql as $$
declare
  is_customer boolean;
  is_business boolean;
  is_employee boolean;
  wants_done boolean;
begin
  if exists (select 1 from public.admins a where a.id = auth.uid()) then
    return new;
  end if;

  is_customer := (auth.uid() = old.customer_id);
  is_business := exists (
    select 1 from public.business_listings l
    where l.id = old.listing_id and l.business_id = auth.uid()
  );
  is_employee := exists (
    select 1 from public.business_employees e
    where e.id = old.assigned_employee_id and e.user_id = auth.uid() and e.status = 'active'
  );

  -- An employee may move exactly one flag on their own job and nothing else.
  if is_employee and not is_business and not is_customer then
    wants_done := new.employee_done;
    new := old;
    new.employee_done := wants_done;
    new.employee_done_at := case
      when wants_done and not old.employee_done then now()
      when not wants_done then null
      else old.employee_done_at
    end;
    return new;
  end if;

  -- Accepting a quote is what unlocks the contact details, so this is the
  -- line that matters most. The area and display name are the customer's to
  -- set too — a business must not be able to rewrite what it was shown.
  if not is_customer then
    new.customer_id := old.customer_id;
    new.quoted_amount := old.quoted_amount;
    new.quote_accepted := old.quote_accepted;
    new.quote_accepted_at := old.quote_accepted_at;
    new.customer_display_name := old.customer_display_name;
    new.area := old.area;
    new.is_business_customer := old.is_business_customer;
    -- A business may clear a confirmation when it re-completes a job, but
    -- must never be able to confirm on the customer's behalf.
    if new.customer_confirmed and not old.customer_confirmed then
      new.customer_confirmed := old.customer_confirmed;
    end if;
  end if;

  -- The other direction: job value drives commission, so a customer must not
  -- be able to zero it, mark it paid, or close the job off themselves. Nor
  -- can they hand their own job to someone else's employee, or move it in the
  -- business's diary.
  if not is_business then
    new.status := old.status;
    new.job_value := old.job_value;
    new.commission := old.commission;
    new.commission_paid := old.commission_paid;
    new.scheduled_slot := old.scheduled_slot;
    new.scheduled_for := old.scheduled_for;
    new.assigned_employee_id := old.assigned_employee_id;
    new.assignment_notes := old.assignment_notes;
    new.assignment_map_url := old.assignment_map_url;
    new.assigned_at := old.assigned_at;
    new.employee_done := old.employee_done;
    new.employee_done_at := old.employee_done_at;
  end if;

  return new;
end $$;

-- RockServ — push notification tokens
-- One row per device per account: people sign in on a phone and a tablet, and
-- a business owner might have the app on two handsets.
--
-- Nobody can read anyone else's tokens. A push token is not a secret in the
-- credential sense, but it does identify a device, and there is no reason for
-- one account to enumerate another's. Sending is done by the send-push Edge
-- Function using the service role, which bypasses these policies.
create table if not exists public.push_tokens (
  token text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null default 'ios',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.push_tokens enable row level security;

create policy "Users can see their own push tokens"
  on public.push_tokens for select
  using (auth.uid() = user_id);

create policy "Users can remove their own push token"
  on public.push_tokens for delete
  using (auth.uid() = user_id);

create index if not exists push_tokens_user_id_idx on public.push_tokens (user_id);

-- Registering goes through a function rather than an upsert, because a handed
-- down or shared handset keeps the same token and the row has to follow
-- whoever is signed in now. A plain upsert cannot do that: ON CONFLICT DO
-- UPDATE has to see the conflicting row first, and the select policy above
-- correctly hides the previous owner's row from the new account. Widening
-- that policy to make the upsert work would let anyone test whether a token
-- exists, so the write is done here instead — always for auth.uid(), never
-- for an id the caller supplies.
create or replace function public.register_push_token(p_token text, p_platform text default 'ios')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in.';
  end if;
  insert into public.push_tokens (token, user_id, platform)
  values (p_token, auth.uid(), coalesce(p_platform, 'ios'))
  on conflict (token) do update
    set user_id = auth.uid(),
        platform = coalesce(p_platform, 'ios'),
        updated_at = now();
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on function public.register_push_token(text, text) from public;
    grant execute on function public.register_push_token(text, text) to authenticated;
  end if;
end $$;

-- RockServ — business verification documents
-- The admin queue has always said document verification wasn't wired up, so
-- tradespeople were being approved on the strength of a typed-in profile.
--
-- The bucket is private, unlike business-media. These are insurance
-- certificates, trade qualifications and company registrations — a public
-- bucket would put them on a guessable URL. Admins read them through a signed
-- link that expires.
insert into storage.buckets (id, name, public)
values ('business-documents', 'business-documents', false)
on conflict (id) do nothing;

-- Businesses write into a folder named after their own id, and can see only
-- that folder. Same shape as the business-media policies, minus public read.
create policy "Businesses can upload their own documents"
  on storage.objects for insert
  with check (bucket_id = 'business-documents' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Businesses can view their own documents"
  on storage.objects for select
  using (bucket_id = 'business-documents' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Businesses can replace their own documents"
  on storage.objects for update
  using (bucket_id = 'business-documents' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Businesses can delete their own documents"
  on storage.objects for delete
  using (bucket_id = 'business-documents' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Admins can view every document"
  on storage.objects for select
  using (
    bucket_id = 'business-documents'
    and exists (select 1 from public.admins a where a.id = auth.uid())
  );

alter table public.businesses
  add column if not exists verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'pending', 'verified', 'rejected')),
  add column if not exists verification_note text not null default '',
  add column if not exists verified_at timestamptz;

create table if not exists public.business_documents (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('insurance', 'trade_certificate', 'company_registration', 'identity', 'other')),
  file_path text not null,
  original_name text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text not null default '',
  uploaded_at timestamptz not null default now(),
  reviewed_at timestamptz
);

alter table public.business_documents enable row level security;

create policy "Businesses can view their own documents record"
  on public.business_documents for select
  using (auth.uid() = business_id);

create policy "Businesses can submit documents"
  on public.business_documents for insert
  with check (auth.uid() = business_id);

create policy "Businesses can withdraw their own documents"
  on public.business_documents for delete
  using (auth.uid() = business_id);

create policy "Admins can view all documents"
  on public.business_documents for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

create policy "Admins can review documents"
  on public.business_documents for update
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

create index if not exists business_documents_business_id_idx on public.business_documents (business_id);
create index if not exists business_documents_status_idx on public.business_documents (status);

-- A business must not be able to mark itself verified — that badge is the
-- whole point of the exercise. Submitting a document moves them to 'pending';
-- only an admin moves them past it.
create or replace function public.enforce_verification_status_ownership()
returns trigger language plpgsql as $$
begin
  if exists (select 1 from public.admins a where a.id = auth.uid()) then
    return new;
  end if;
  if new.verification_status is distinct from old.verification_status then
    -- The one transition a business may make itself: submitting for review.
    if not (old.verification_status in ('unverified', 'rejected') and new.verification_status = 'pending') then
      new.verification_status := old.verification_status;
    end if;
  end if;
  new.verification_note := old.verification_note;
  new.verified_at := old.verified_at;
  return new;
end $$;

drop trigger if exists businesses_verification_ownership on public.businesses;
create trigger businesses_verification_ownership
  before update on public.businesses
  for each row execute function public.enforce_verification_status_ownership();

-- RockServ — the job description as the opening chat message
-- The description was a cramped line above the thread. It is the single most
-- important thing the business reads, so it now opens the conversation
-- instead, sent as a message from the customer.
--
-- That exposed a gap. The contact filter only ever covered chat_messages, so
-- "call me on 54001234" typed into the job description reached the business
-- immediately, before any quote — straight past the masking the filter exists
-- to protect. The same rule now applies to job_details.
create or replace function public.reject_contact_details_in_request()
returns trigger language plpgsql as $$
begin
  if public.looks_like_contact_details(new.job_details) then
    raise exception 'Phone numbers and contact handles cannot be sent in a job description.'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

drop trigger if exists service_requests_no_contact_details on public.service_requests;
create trigger service_requests_no_contact_details
  before insert or update of job_details on public.service_requests
  for each row execute function public.reject_contact_details_in_request();

-- RockServ — blocking the off-app payout
-- Masking contact details stops the casual swap of phone numbers. It does not
-- stop the other half of the same move: "send it to my Revolut" or "cash in
-- hand and we skip the app". That is where the commission is lost, so those
-- go the same way as a phone number.
--
-- Split from looks_like_contact_details on purpose. It is a different
-- offence and deserves a different explanation to the person who typed it,
-- and keeping the two lists apart means neither has to be loosened to fix
-- the other.
--
-- Bare mentions of cash are deliberately NOT here. Until RockServ takes
-- payment in the app, "can I pay cash on the day?" is an ordinary question
-- with no in-app answer, and blocking it would punish people for using the
-- app correctly. Only the phrasings that mean evasion are caught.
create or replace function public.looks_like_payment_evasion(body text)
returns boolean
language plpgsql
immutable
as $$
begin
  if body is null then
    return false;
  end if;

  -- Money apps and bank details. Revolut in particular is how this would
  -- actually happen in Gibraltar.
  if body ~* '(revolut|pay\s*pal|venmo|zelle|cash\s*app\M|bizum|monzo|starling|transferwise|wise\.com|\miban\M|sort\s*code|bank\s*transfer|bank\s*details|account\s*(number|details)|swift\s*code)' then
    return true;
  end if;

  -- Taking it off the platform, said plainly. The trailing \M keeps "apple"
  -- and "apply" out of it.
  if body ~* '(off|outside|outside\s+of|away\s+from|without|bypass|bypassing|skip|skipping|avoid|avoiding|not\s+through)\s+(the\s+|this\s+)?app\M' then
    return true;
  end if;
  if body ~* 'off[\s-]*platform' then
    return true;
  end if;

  -- Cash, but only where the phrase itself is the evasion.
  if body ~* '(cash\s*in\s*hand|cash\s*job|cash\s+deal|under\s+the\s+table|off\s+the\s+books)' then
    return true;
  end if;

  -- Dealing directly. Narrow on purpose: "between us" and "go direct" are
  -- ordinary English ("I will go directly to the merchant for the tiles"), so
  -- only phrasings that name the payment or the deal count.
  if body ~* '(pay\s+(me|you)\s+direct(ly)?|deal\s+direct(ly)?|keep\s+it\s+between\s+us)' then
    return true;
  end if;

  return false;
end $$;

-- Both rules now run on chat messages and on the job description, each with
-- its own message so the sender is told which line they crossed.
create or replace function public.reject_contact_details_in_chat()
returns trigger language plpgsql as $$
begin
  if new.kind = 'text' then
    if public.looks_like_contact_details(new.text) then
      raise exception 'Phone numbers and contact handles cannot be sent in RockServ chat.'
        using errcode = 'check_violation';
    end if;
    if public.looks_like_payment_evasion(new.text) then
      raise exception 'Payment details and arrangements outside RockServ cannot be sent in chat.'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

create or replace function public.reject_contact_details_in_request()
returns trigger language plpgsql as $$
begin
  if public.looks_like_contact_details(new.job_details) then
    raise exception 'Phone numbers and contact handles cannot be sent in a job description.'
      using errcode = 'check_violation';
  end if;
  if public.looks_like_payment_evasion(new.job_details) then
    raise exception 'Payment details and arrangements outside RockServ cannot be sent in a job description.'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- RockServ — in-app payment via Stripe Connect
-- The money model inverts here. Until now a business was paid directly by the
-- customer and RockServ invoiced it afterwards for commission, which meant
-- chasing money that had already left the building. Now the customer pays
-- through the app: Stripe takes the platform's cut as an application fee and
-- transfers the rest to the business's own connected account. Commission
-- never reaches the business, so there is nothing to chase.
--
-- Each business gets a Stripe Express account. Stripe runs the identity and
-- bank-details onboarding, which is the part RockServ has no business holding
-- and no licence to hold.
alter table public.businesses add column if not exists stripe_account_id text unique;
-- Mirrors of Stripe's own flags, kept current by the account.updated webhook.
-- charges_enabled is the one that gates taking money: an account can exist,
-- and have submitted its details, and still not be cleared to be paid.
alter table public.businesses add column if not exists stripe_charges_enabled boolean not null default false;
alter table public.businesses add column if not exists stripe_payouts_enabled boolean not null default false;
alter table public.businesses add column if not exists stripe_details_submitted boolean not null default false;

-- A business may ask for a deposit before starting. The amount is its own
-- choice, capped only by the job itself — see the trigger below.
alter table public.service_requests add column if not exists deposit_amount numeric(10, 2);
alter table public.service_requests add column if not exists deposit_requested_at timestamptz;

-- One row per payment the customer makes on a job: at most one deposit and
-- one final payment. commission is the application fee taken out of that
-- payment, recorded at the time so a later rate change cannot rewrite history.
--
-- Written only by the edge functions (service role). Clients read their own
-- rows and never write: a client that could insert here could mark a job paid
-- without any money moving.
create table if not exists public.job_payments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.service_requests (id) on delete cascade,
  kind text not null check (kind in ('deposit', 'final')),
  amount numeric(10, 2) not null check (amount > 0),
  commission numeric(10, 2) not null default 0 check (commission >= 0),
  stripe_payment_intent_id text unique,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'refunded')),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  refunded_at timestamptz
);

-- One paid payment of each kind per job. A second attempt while the first is
-- still pending is fine and expected — people abandon a card sheet and come
-- back — but two successful charges for the same thing is not.
create unique index if not exists job_payments_one_paid_per_kind
  on public.job_payments (request_id, kind)
  where status = 'paid';

create index if not exists job_payments_request_idx on public.job_payments (request_id);

alter table public.job_payments enable row level security;

drop policy if exists "Job parties can view payments" on public.job_payments;
create policy "Job parties can view payments"
  on public.job_payments for select
  using (
    exists (
      select 1 from public.service_requests r
      join public.business_listings l on l.id = r.listing_id
      where r.id = job_payments.request_id
        and (r.customer_id = auth.uid() or l.business_id = auth.uid())
    )
  );

drop policy if exists "Admins can view all job payments" on public.job_payments;
create policy "Admins can view all job payments"
  on public.job_payments for select
  using (exists (select 1 from public.admins a where a.id = auth.uid()));

-- The deposit is the business's to ask for and the customer's to refuse, so
-- it goes on the business side of the ownership fence alongside job_value.
-- A customer who could write it could ask themselves for a deposit of nothing
-- and a business who could write the paid flags could mark itself paid.
create or replace function public.enforce_service_request_field_ownership()
returns trigger language plpgsql as $$
declare
  is_customer boolean;
  is_business boolean;
  is_employee boolean;
  wants_done boolean;
begin
  if exists (select 1 from public.admins a where a.id = auth.uid()) then
    return new;
  end if;

  is_customer := (auth.uid() = old.customer_id);
  is_business := exists (
    select 1 from public.business_listings l
    where l.id = old.listing_id and l.business_id = auth.uid()
  );
  is_employee := exists (
    select 1 from public.business_employees e
    where e.id = old.assigned_employee_id and e.user_id = auth.uid() and e.status = 'active'
  );

  -- An employee may move exactly one flag on their own job and nothing else.
  if is_employee and not is_business and not is_customer then
    wants_done := new.employee_done;
    new := old;
    new.employee_done := wants_done;
    new.employee_done_at := case
      when wants_done and not old.employee_done then now()
      when not wants_done then null
      else old.employee_done_at
    end;
    return new;
  end if;

  -- Accepting a quote is what unlocks the contact details, so this is the
  -- line that matters most. The area and display name are the customer's to
  -- set too — a business must not be able to rewrite what it was shown.
  if not is_customer then
    new.customer_id := old.customer_id;
    new.quoted_amount := old.quoted_amount;
    new.quote_accepted := old.quote_accepted;
    new.quote_accepted_at := old.quote_accepted_at;
    new.customer_display_name := old.customer_display_name;
    new.area := old.area;
    new.is_business_customer := old.is_business_customer;
    -- A business may clear a confirmation when it re-completes a job, but
    -- must never be able to confirm on the customer's behalf.
    if new.customer_confirmed and not old.customer_confirmed then
      new.customer_confirmed := old.customer_confirmed;
    end if;
  end if;

  -- The other direction: job value drives commission, so a customer must not
  -- be able to zero it, mark it paid, or close the job off themselves. Nor
  -- can they hand their own job to someone else's employee, or move it in the
  -- business's diary, or waive the deposit they were asked for.
  if not is_business then
    new.status := old.status;
    new.job_value := old.job_value;
    new.commission := old.commission;
    new.commission_paid := old.commission_paid;
    new.scheduled_slot := old.scheduled_slot;
    new.scheduled_for := old.scheduled_for;
    new.assigned_employee_id := old.assigned_employee_id;
    new.assignment_notes := old.assignment_notes;
    new.assignment_map_url := old.assignment_map_url;
    new.assigned_at := old.assigned_at;
    new.employee_done := old.employee_done;
    new.employee_done_at := old.employee_done_at;
    new.deposit_amount := old.deposit_amount;
    new.deposit_requested_at := old.deposit_requested_at;
  end if;

  -- Raising the deposit after it has been paid would mean asking for money
  -- against a figure the customer never agreed to, so it is frozen once a
  -- deposit payment has succeeded.
  if new.deposit_amount is distinct from old.deposit_amount
     and exists (
       select 1 from public.job_payments p
       where p.request_id = old.id and p.kind = 'deposit' and p.status = 'paid'
     ) then
    raise exception 'The deposit has already been paid and cannot be changed.'
      using errcode = 'check_violation';
  end if;

  return new;
end $$;

-- A deposit is money taken before any work exists to show for it, so it is
-- bounded by the job it belongs to. The quote is the only agreed figure at
-- that point; without one there is nothing to take a deposit against.
create or replace function public.check_deposit_amount()
returns trigger language plpgsql as $$
declare
  ceiling numeric(10, 2);
begin
  if new.deposit_amount is null then
    return new;
  end if;
  if new.deposit_amount <= 0 then
    raise exception 'A deposit has to be more than nothing.'
      using errcode = 'check_violation';
  end if;

  ceiling := coalesce(new.job_value, new.quoted_amount);
  if ceiling is null then
    raise exception 'Send the customer a quote before asking for a deposit.'
      using errcode = 'check_violation';
  end if;
  if new.deposit_amount > ceiling then
    raise exception 'A deposit cannot be more than the job itself (%).', ceiling
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- The name matters, and is not free to change. Postgres fires BEFORE triggers
-- in alphabetical order, and this one has to run after
-- service_requests_field_ownership. That trigger is what puts back the values
-- a customer is not allowed to touch — including this one. Run the bounds
-- check first and a customer trying to waive their own deposit is met with
-- "a deposit has to be more than nothing" rather than being quietly ignored:
-- the write is refused either way, but one of those explains nothing and
-- reads like a bug. "validate" sorts after "field_ownership"; "deposit_bounds"
-- did not.
drop trigger if exists service_requests_deposit_bounds on public.service_requests;
drop trigger if exists service_requests_validate_deposit on public.service_requests;
create trigger service_requests_validate_deposit
  before insert or update of deposit_amount on public.service_requests
  for each row execute function public.check_deposit_amount();

-- RockServ — in-app payment is the only payment
-- A deposit exists to be paid before work starts, so every screen that decides
-- whether a job can proceed needs to know whether it has been. Deriving that
-- from job_payments meant a second query everywhere it was asked, so the job
-- carries the answer itself. Written only by the webhook, which is the only
-- thing that knows a payment actually succeeded.
alter table public.service_requests add column if not exists deposit_paid_at timestamptz;

-- Neither side may set it. A business that could would be marking itself paid;
-- a customer that could would be skipping the deposit altogether.
create or replace function public.enforce_deposit_paid_at()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and new.deposit_paid_at is distinct from old.deposit_paid_at then
    new.deposit_paid_at := old.deposit_paid_at;
  end if;
  return new;
end $$;

drop trigger if exists service_requests_deposit_paid_readonly on public.service_requests;
create trigger service_requests_deposit_paid_readonly
  before update on public.service_requests
  for each row execute function public.enforce_deposit_paid_at();

-- RockServ — access codes
-- The app is on the App Store while only businesses are being tested, so the
-- customer side is gated behind a code until there is something worth signing
-- up for.
--
-- The code lives here rather than in the app for two reasons: it can be
-- changed without shipping anything, and lifting the gate later is a delete
-- rather than a release. No code row means that area is open to everyone,
-- which is the end state.
create table if not exists public.app_access_codes (
  area text primary key,
  code text not null,
  updated_at timestamptz not null default now()
);

-- Nobody reads this table directly. The check below is security definer, so it
-- can compare against the code without ever handing it out — a client that
-- could select from here would simply read the answer.
alter table public.app_access_codes enable row level security;

create or replace function public.check_access_code(p_area text, p_code text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  stored text;
begin
  select code into stored from public.app_access_codes where area = p_area;
  -- No row means no gate. Deleting the row is how this is switched off.
  if stored is null then
    return true;
  end if;
  return stored = coalesce(p_code, '');
end $$;

revoke all on function public.check_access_code(text, text) from public;
grant execute on function public.check_access_code(text, text) to anon, authenticated;

-- Whether an area is gated at all, so the app can skip asking once the row is
-- gone. Says nothing about the code itself.
create or replace function public.access_code_required(p_area text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (select 1 from public.app_access_codes where area = p_area)
$$;

revoke all on function public.access_code_required(text) from public;
grant execute on function public.access_code_required(text) to anon, authenticated;

-- RockServ — nothing goes silent
-- A request sat at 'pending' forever if the business never opened the app, and
-- the customer had no way to tell a busy tradesman from an abandoned account.
-- Silence is the worst outcome in the app: a decline at least lets someone move
-- on, and because the request went through RockServ, the silence reads as ours.
--
-- Two halves. The business gets nudged after a day. The customer gets told how
-- long it has been and offered a way out — never an automatic one, because only
-- they know whether this is a burst pipe or a conservatory quote.
alter table public.service_requests
  -- The first time the business said anything at all: accepted, declined,
  -- quoted, or sent a chat message. The clock stops here and is never
  -- restarted, so a long job is not penalised for being long.
  add column if not exists first_business_reply_at timestamptz,
  -- So the nudge goes out once rather than every time the job runs.
  add column if not exists reply_nudged_at timestamptz;

-- The nudge job asks exactly one question: which pending requests have had no
-- reply. Worth an index, because it will ask every hour forever.
create index if not exists service_requests_awaiting_reply_idx
  on public.service_requests (created_at)
  where status = 'pending' and first_business_reply_at is null;

-- Neither party may write these. A business that could set its own reply time
-- would be able to look responsive without replying, and the response figure
-- customers see is built from this column.
--
-- Must sort after service_requests_field_ownership: that trigger reverts a
-- status change the caller was not allowed to make, and stamping a reply from
-- a change that is about to be thrown away would record a reply that never
-- happened. BEFORE triggers fire in alphabetical order, and 'reply_tracking'
-- follows 'field_ownership'.
create or replace function public.enforce_reply_tracking()
returns trigger language plpgsql as $$
begin
  -- pg_trigger_depth() is 1 for a direct update and 2 when this runs from
  -- inside the chat_messages trigger below, which is the one path allowed to
  -- stamp a reply on someone's behalf.
  if auth.uid() is not null and pg_trigger_depth() <= 1 then
    new.first_business_reply_at := old.first_business_reply_at;
    new.reply_nudged_at := old.reply_nudged_at;
  end if;

  -- Accepting, declining or putting a number on it is a reply.
  if new.first_business_reply_at is null
     and (
       (old.status = 'pending' and new.status is distinct from old.status)
       or (new.quoted_amount is not null and old.quoted_amount is null)
     ) then
    new.first_business_reply_at := now();
  end if;

  return new;
end $$;

drop trigger if exists service_requests_reply_tracking on public.service_requests;
create trigger service_requests_reply_tracking
  before update on public.service_requests
  for each row execute function public.enforce_reply_tracking();

-- Saying something in the chat is a reply too — arguably the most useful kind,
-- since "I'll come and look on Thursday" is what a customer actually wants.
create or replace function public.stamp_reply_from_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.sender = 'business' then
    update public.service_requests
       set first_business_reply_at = now()
     where id = new.request_id
       and first_business_reply_at is null;
  end if;
  return new;
end $$;

drop trigger if exists chat_messages_stamp_reply on public.chat_messages;
create trigger chat_messages_stamp_reply
  after insert on public.chat_messages
  for each row execute function public.stamp_reply_from_message();

-- A new request has not been replied to and has not been nudged, whatever the
-- client sends. Replaces the version above with those two lines added.
create or replace function public.reset_service_request_progress()
returns trigger language plpgsql as $$
begin
  new.quoted_amount := null;
  new.quote_accepted := false;
  new.quote_accepted_at := null;
  new.customer_confirmed := false;
  new.job_value := null;
  new.commission := null;
  new.commission_paid := false;
  new.first_business_reply_at := null;
  new.reply_nudged_at := null;
  return new;
end $$;

-- How quickly each listing answers, for the line customers see before they
-- choose. Security definer because working it out means reading every
-- business's requests, which no customer may do — only the aggregate comes
-- back, never a row.
--
-- Three replies minimum: a median of one job is not a habit, and labelling a
-- business off a sample of one is worse than saying nothing. Ninety days so a
-- business that was quick last year cannot coast on it.
create or replace function public.listing_response_times()
returns table (listing_id uuid, median_reply_minutes numeric, sample_count bigint)
language sql
security definer
set search_path = public
as $$
  select r.listing_id,
         round(
           (percentile_cont(0.5) within group (
             order by extract(epoch from (r.first_business_reply_at - r.created_at)) / 60.0
           ))::numeric,
           0
         ) as median_reply_minutes,
         count(*) as sample_count
    from public.service_requests r
   where r.first_business_reply_at is not null
     and r.created_at > now() - interval '90 days'
   group by r.listing_id
  having count(*) >= 3
$$;

revoke all on function public.listing_response_times() from public;
grant execute on function public.listing_response_times() to anon, authenticated;

-- RockServ — nothing unpayable
-- Stripe will not process a card charge below 30p in sterling, and a deposit
-- under that could be requested, accepted, and then simply refuse to be paid:
-- the customer got "Could not start the payment" with no way to act on it.
--
-- The screens check this too, so the business is told while they are typing.
-- This is the backstop, and the reason the number lives in two places is that
-- a screen can be bypassed and this cannot.
create or replace function public.check_deposit_amount()
returns trigger language plpgsql as $$
declare
  ceiling numeric(10, 2);
begin
  if new.deposit_amount is null then
    return new;
  end if;
  if new.deposit_amount <= 0 then
    raise exception 'A deposit has to be more than nothing.'
      using errcode = 'check_violation';
  end if;
  if new.deposit_amount < 0.30 then
    raise exception 'Card payments have to be at least £0.30, so a deposit cannot be less than that.'
      using errcode = 'check_violation';
  end if;

  ceiling := coalesce(new.job_value, new.quoted_amount);
  if ceiling is null then
    raise exception 'Send the customer a quote before asking for a deposit.'
      using errcode = 'check_violation';
  end if;
  if new.deposit_amount > ceiling then
    raise exception 'A deposit cannot be more than the job itself (%).', ceiling
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- Gib Trades — reviews only for completed jobs
-- A review must point at the reviewer's own request, for the same listing,
-- and that job must be completed. Only one review per request. The app
-- screens already hide the button; this is the backstop for direct API calls.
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

create unique index if not exists reviews_one_per_request_idx on public.reviews (request_id);
