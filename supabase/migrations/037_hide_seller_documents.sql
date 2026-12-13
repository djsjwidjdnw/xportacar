-- =====================================================================
-- 037_hide_seller_documents.sql — vehicle document photos (registration /
-- Mulkiya, insurance, service book, door-jamb VIN plate) are staff-only, and the
-- public photo bucket can no longer be listed anonymously.
--
-- The hole: the Inspector app saves those document photos as vehicle_photos
-- rows with category 'documents' (files in the PUBLIC vehicle-photos bucket),
-- and "photos viewable when parent vehicle is" returned every row of a listed
-- car to anyone. The web vehicle page and the buyer app show every photo except
-- paint_thickness, so a listed car would show its registration card — the
-- seller's name and details — to every visitor, undoing the seller-PII work
-- (migrations 028–030, seller contact moved to staff-only vehicle_sellers).
-- Separately, "vehicle_photos_public_read" (role public) let anyone call the
-- Storage list API and enumerate documents/<uid>/… file names.
--
-- Now:
--   * vehicle_photos rows in category 'documents' are visible to admins and to
--     the car's own inspector only; every other photo keeps following the
--     vehicle's visibility (buyer galleries simply stop receiving document rows —
--     no app change needed; the engine-bay VIN plate photo stays public);
--   * listing vehicle-photos objects needs an admin, or an inspector inside their
--     own <prefix>/<uid>/ folder (the Inspector app checks its uploads that way).
--     Public image URLs (/object/public, /render/image/public) don't use these
--     policies, so galleries and thumbnails keep working.
--
-- Creates no table. Idempotent.
-- =====================================================================

drop policy if exists "photos viewable when parent vehicle is" on public.vehicle_photos;
drop policy if exists "photos viewable with the vehicle; documents staff-only" on public.vehicle_photos;
create policy "photos viewable with the vehicle; documents staff-only"
  on public.vehicle_photos for select
  using (
    exists (select 1 from public.vehicles v where v.id = vehicle_photos.vehicle_id)
    and (
      category <> 'documents'
      or public.is_admin(auth.uid())
      or public.inspector_owns_vehicle(vehicle_id)
    )
  );

drop policy if exists "vehicle_photos_public_read" on storage.objects;
drop policy if exists "vehicle_photos_staff_list" on storage.objects;
create policy "vehicle_photos_staff_list" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'vehicle-photos'
    and (
      public.is_admin(auth.uid())
      or (
        public.is_inspector(auth.uid())
        and (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );
