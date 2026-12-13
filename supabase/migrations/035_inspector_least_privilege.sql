-- =====================================================================
-- 035_inspector_least_privilege.sql — inspectors only reach their own
-- inspections; everything else that said "staff" now says "admin".
--
-- The hole: inspector signup is open and auto-approved (migration 013, Apple
-- 3.2 public audience), and is_staff() counts inspectors as staff. So anyone
-- who registered in the Inspector app could, straight through PostgREST:
--   * read every profile (buyers' email, phone, company, KYC fields),
--     every invoice (amounts, delivery addresses), every KYC submission,
--     every seller's name/phone/email (vehicle_sellers), every counter offer,
--     every inspector application and every status event;
--   * update ANY vehicle (status, prices) and insert vehicles in any status,
--     insert/update/delete ANY auction (listing price, end time, winner),
--     shipping rates, valuations, photos/damages/paint readings of any car,
--     KYC submission rows, counter offers and inspector applications;
--   * read other inspectors' ID documents (inspector-docs bucket) and write
--     anywhere in the public vehicle-photos bucket.
--
-- What inspectors actually do (xportacar-inspection, every bundle since the
-- 2026-05-14 first release): read/update vehicles assigned to them
-- (inspector_id) or created by them, while the car is still before listing
-- (draft, inspection_scheduled, inspected, pending_review, changes_requested);
-- insert a new vehicle as theirs; write its photos, damages, paint readings and
-- seller contact; upload to vehicle-photos under <prefix>/<their uid>/ and to
-- inspector-docs under <their uid>/. This migration allows exactly that.
--
-- Admins (admin, superadmin) keep everything. Buyers are unaffected (no
-- buyer-facing policy changes). Server code holding the service role is
-- unaffected (it bypasses RLS).
--
-- Creates no table (grants rule: nothing to grant). Idempotent.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Helpers (SECURITY DEFINER so they read profiles/vehicles without RLS
--    recursion; search_path '' so nothing can shadow the tables).
-- ---------------------------------------------------------------------
create or replace function public.is_inspector(uid uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = uid and role = 'inspector');
$$;

-- The caller is an inspector and the vehicle is theirs (assigned or created).
create or replace function public.inspector_owns_vehicle(p_vehicle_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_inspector(auth.uid()) and exists (
    select 1 from public.vehicles v
     where v.id = p_vehicle_id
       and (v.inspector_id = auth.uid() or v.created_by = auth.uid())
  );
$$;

-- ...and the car is still before listing, so the inspection is open.
create or replace function public.inspector_can_edit_vehicle(p_vehicle_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_inspector(auth.uid()) and exists (
    select 1 from public.vehicles v
     where v.id = p_vehicle_id
       and (v.inspector_id = auth.uid() or v.created_by = auth.uid())
       and v.status in ('draft', 'inspection_scheduled', 'inspected', 'pending_review', 'changes_requested')
  );
$$;

-- Pin the search_path of the two older helpers too (Supabase linter 0011).
alter function public.is_admin(uuid) set search_path = '';
alter function public.is_staff(uuid) set search_path = '';

-- ---------------------------------------------------------------------
-- 2. Reads that were "self or staff" become "self or admin".
-- ---------------------------------------------------------------------
drop policy if exists "profiles are viewable by self or staff" on public.profiles;
drop policy if exists "profiles are viewable by self or admin" on public.profiles;
create policy "profiles are viewable by self or admin"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin(auth.uid()));

drop policy if exists "buyers see own invoices" on public.invoices;
drop policy if exists "buyers see own invoices, admins see all" on public.invoices;
create policy "buyers see own invoices, admins see all"
  on public.invoices for select
  using (auth.uid() = buyer_id or public.is_admin(auth.uid()));

drop policy if exists "users see own kyc" on public.kyc_submissions;
drop policy if exists "users see own kyc, admins see all" on public.kyc_submissions;
create policy "users see own kyc, admins see all"
  on public.kyc_submissions for select
  using (auth.uid() = user_id or public.is_admin(auth.uid()));

drop policy if exists "staff update kyc" on public.kyc_submissions;
drop policy if exists "admins update kyc" on public.kyc_submissions;
create policy "admins update kyc"
  on public.kyc_submissions for update
  using (public.is_admin(auth.uid()));

drop policy if exists "bidders see their counter offers" on public.counter_offers;
drop policy if exists "bidders see their counter offers, admins see all" on public.counter_offers;
create policy "bidders see their counter offers, admins see all"
  on public.counter_offers for select
  using (auth.uid() = bidder_id or public.is_admin(auth.uid()));

drop policy if exists "staff update counter offers" on public.counter_offers;
drop policy if exists "admins update counter offers" on public.counter_offers;
create policy "admins update counter offers"
  on public.counter_offers for update
  using (public.is_admin(auth.uid()));

drop policy if exists "users read own inspector application" on public.inspector_applications;
drop policy if exists "users read own inspector application, admins read all" on public.inspector_applications;
create policy "users read own inspector application, admins read all"
  on public.inspector_applications for select to authenticated
  using (auth.uid() = user_id or public.is_admin(auth.uid()));

drop policy if exists "staff update inspector applications" on public.inspector_applications;
drop policy if exists "admins update inspector applications" on public.inspector_applications;
create policy "admins update inspector applications"
  on public.inspector_applications for update to authenticated
  using (public.is_admin(auth.uid()));

drop policy if exists "status events visible to buyer or staff" on public.vehicle_status_events;
drop policy if exists "status events visible to buyer or admin" on public.vehicle_status_events;
create policy "status events visible to buyer or admin"
  on public.vehicle_status_events for select to authenticated
  using (
    public.is_admin(auth.uid())
    or exists (
      select 1 from public.auctions a
       where a.vehicle_id = vehicle_status_events.vehicle_id
         and a.winner_id = auth.uid()
    )
  );

drop policy if exists "staff insert status events" on public.vehicle_status_events;
drop policy if exists "admins insert status events" on public.vehicle_status_events;
create policy "admins insert status events"
  on public.vehicle_status_events for insert to authenticated
  with check (public.is_admin(auth.uid()));

-- Saved shipping quotes carry a buyer id; nothing reads them publicly.
drop policy if exists "everyone can read shipping quotes" on public.shipping_quotes;
drop policy if exists "buyers read own shipping quotes, admins read all" on public.shipping_quotes;
create policy "buyers read own shipping quotes, admins read all"
  on public.shipping_quotes for select
  using (auth.uid() = buyer_id or public.is_admin(auth.uid()));

-- Pre-launch signups are written only by /api/prelaunch/signup (service role,
-- with validation). The open anon/authenticated INSERT let anyone write rows
-- straight through PostgREST, skipping that validation.
drop policy if exists "Public can submit prelaunch signup" on public.prelaunch_signups;

-- ---------------------------------------------------------------------
-- 3. Listings, prices and catalogue data: admins only.
-- ---------------------------------------------------------------------
drop policy if exists "staff manage auctions" on public.auctions;
drop policy if exists "admins manage auctions" on public.auctions;
create policy "admins manage auctions"
  on public.auctions for all
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "staff manage shipping rates" on public.shipping_rates;
drop policy if exists "admins manage shipping rates" on public.shipping_rates;
create policy "admins manage shipping rates"
  on public.shipping_rates for all
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "staff write valuations" on public.vehicle_valuations;
drop policy if exists "admins write valuations" on public.vehicle_valuations;
create policy "admins write valuations"
  on public.vehicle_valuations for all
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------
-- 4. Vehicles: admins anything; inspectors only their own car, only before
--    listing, and only into a before-listing status.
-- ---------------------------------------------------------------------
drop policy if exists "staff can insert vehicles" on public.vehicles;
drop policy if exists "admins and inspectors insert vehicles" on public.vehicles;
create policy "admins and inspectors insert vehicles"
  on public.vehicles for insert
  with check (
    public.is_admin(auth.uid())
    or (
      public.is_inspector(auth.uid())
      and created_by = auth.uid()
      and (inspector_id is null or inspector_id = auth.uid())
      and status in ('draft', 'inspection_scheduled', 'inspected', 'pending_review', 'changes_requested')
    )
  );

drop policy if exists "staff can update vehicles" on public.vehicles;
drop policy if exists "admins and assigned inspectors update vehicles" on public.vehicles;
create policy "admins and assigned inspectors update vehicles"
  on public.vehicles for update
  using (
    public.is_admin(auth.uid())
    or (
      public.is_inspector(auth.uid())
      and (inspector_id = auth.uid() or created_by = auth.uid())
      and status in ('draft', 'inspection_scheduled', 'inspected', 'pending_review', 'changes_requested')
    )
  )
  with check (
    public.is_admin(auth.uid())
    or (
      public.is_inspector(auth.uid())
      and (inspector_id = auth.uid() or created_by = auth.uid())
      and status in ('draft', 'inspection_scheduled', 'inspected', 'pending_review', 'changes_requested')
    )
  );

-- ---------------------------------------------------------------------
-- 5. A car's photos, damages, paint readings and seller contact: admins
--    anything; inspectors only on their own open inspection. (Public reads of
--    photos/damages/paint readings are unchanged: they follow the vehicle.)
-- ---------------------------------------------------------------------
drop policy if exists "staff manage photos" on public.vehicle_photos;
drop policy if exists "admins manage photos" on public.vehicle_photos;
drop policy if exists "inspectors manage photos of their open inspections" on public.vehicle_photos;
create policy "admins manage photos"
  on public.vehicle_photos for all
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));
create policy "inspectors manage photos of their open inspections"
  on public.vehicle_photos for all
  using (public.inspector_can_edit_vehicle(vehicle_id))
  with check (public.inspector_can_edit_vehicle(vehicle_id));

drop policy if exists "staff manage damages" on public.vehicle_damages;
drop policy if exists "admins manage damages" on public.vehicle_damages;
drop policy if exists "inspectors manage damages of their open inspections" on public.vehicle_damages;
create policy "admins manage damages"
  on public.vehicle_damages for all
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));
create policy "inspectors manage damages of their open inspections"
  on public.vehicle_damages for all
  using (public.inspector_can_edit_vehicle(vehicle_id))
  with check (public.inspector_can_edit_vehicle(vehicle_id));

drop policy if exists "staff manage paint readings" on public.paint_thickness_readings;
drop policy if exists "admins manage paint readings" on public.paint_thickness_readings;
drop policy if exists "inspectors manage paint readings of their open inspections" on public.paint_thickness_readings;
create policy "admins manage paint readings"
  on public.paint_thickness_readings for all
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));
create policy "inspectors manage paint readings of their open inspections"
  on public.paint_thickness_readings for all
  using (public.inspector_can_edit_vehicle(vehicle_id))
  with check (public.inspector_can_edit_vehicle(vehicle_id));

drop policy if exists "seller contact writable by staff" on public.vehicle_sellers;
drop policy if exists "seller contact readable by staff" on public.vehicle_sellers;
drop policy if exists "admins manage seller contact" on public.vehicle_sellers;
drop policy if exists "inspectors manage seller contact of their open inspections" on public.vehicle_sellers;
drop policy if exists "inspectors read seller contact of their vehicles" on public.vehicle_sellers;
create policy "admins manage seller contact"
  on public.vehicle_sellers for all
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));
create policy "inspectors manage seller contact of their open inspections"
  on public.vehicle_sellers for all
  using (public.inspector_can_edit_vehicle(vehicle_id))
  with check (public.inspector_can_edit_vehicle(vehicle_id));
create policy "inspectors read seller contact of their vehicles"
  on public.vehicle_sellers for select
  using (public.inspector_owns_vehicle(vehicle_id));

-- ---------------------------------------------------------------------
-- 6. Storage.
-- ---------------------------------------------------------------------
-- Inspector ID documents: the owner or an admin (was: any staff).
drop policy if exists "inspector_docs_select_owner_or_staff" on storage.objects;
drop policy if exists "inspector_docs_select_owner_or_admin" on storage.objects;
create policy "inspector_docs_select_owner_or_admin" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'inspector-docs'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin(auth.uid())
    )
  );

-- vehicle-photos uploads: admins anywhere; inspectors only under
-- <photos|documents|other|damages>/<their uid>/ (the app's key format since
-- the first release). Was: inspectors anywhere, including _internal/.
drop policy if exists "vehicle_photos_staff_insert" on storage.objects;
create policy "vehicle_photos_staff_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'vehicle-photos'
    and (
      public.is_admin(auth.uid())
      or (
        public.is_inspector(auth.uid())
        and (storage.foldername(name))[1] in ('photos', 'documents', 'other', 'damages')
        and (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

-- The public photo bucket accepts raster images (and the admin's platform
-- settings JSON) only — no HTML, SVG or other files under our project URL.
update storage.buckets
   set allowed_mime_types = array[
         'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
         'image/gif', 'image/avif', 'application/json'
       ]
 where id = 'vehicle-photos';
