-- =====================================================================
-- 042_vehicle_documents_bucket.sql — seller document photos live in a
-- private bucket; admins and the car's inspector open them by signed URL.
--
-- Before: migration 037 hid the vehicle_photos ROWS in category 'documents'
-- (registration / Mulkiya, insurance, service book, door-jamb VIN plate) from
-- everyone but staff, but the FILES stayed in the public vehicle-photos
-- bucket: anyone holding a URL could open a seller's registration card.
--
-- Now (approved by Chase, December 2026 follow-up):
--   * New private bucket vehicle-documents. The Inspector app uploads every
--     document-category photo there as documents/<inspector uid>/<file> and
--     stores its authenticated URL
--     (.../storage/v1/object/authenticated/vehicle-documents/<path>) on the
--     vehicle_photos row; nothing about it is reachable without a token.
--   * Read (sign / list / download): admins; an inspector inside their own
--     documents/<uid>/ folder (the app verifies its uploads that way); and the
--     inspector who owns the vehicle a document row points at, so a reassigned
--     car's documents stay readable to its new inspector —
--     public.can_read_vehicle_document().
--   * Upload: admins, or an inspector into their own documents/<uid>/ folder.
--     Replace: admins only. Delete: admins, or the uploader (the app removes
--     a 0-byte upload).
--   * Existing files: moved by the Storage API (scripts/move-vehicle-documents.mjs
--     moves the bytes and rewrites the rows; SQL cannot move Storage bytes).
--
-- Creates no table. Additive: one bucket, one function, four storage
-- policies. Idempotent. Rehearsed in a rolled-back transaction, read back
-- after applying.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vehicle-documents', 'vehicle-documents', false, 26214400,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do update
   set public = false,
       file_size_limit = excluded.file_size_limit,
       allowed_mime_types = excluded.allowed_mime_types;

-- Who may read a vehicle-documents object. SECURITY DEFINER so the
-- vehicle_photos lookup is not itself filtered by that table's RLS.
create or replace function public.can_read_vehicle_document(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin(auth.uid())
      or (
        public.is_inspector(auth.uid())
        and (
          (    (storage.foldername(p_name))[1] = 'documents'
           and (storage.foldername(p_name))[2] = auth.uid()::text)
          or exists (
            select 1
              from public.vehicle_photos vp
             where vp.category = 'documents'
               and split_part(vp.url, '/vehicle-documents/', 2) = p_name
               and public.inspector_owns_vehicle(vp.vehicle_id)
          )
        )
      );
$$;
revoke all on function public.can_read_vehicle_document(text) from public, anon;
grant execute on function public.can_read_vehicle_document(text) to authenticated, service_role;

drop policy if exists "vehicle_documents_read" on storage.objects;
create policy "vehicle_documents_read" on storage.objects
  for select to authenticated
  using (bucket_id = 'vehicle-documents' and public.can_read_vehicle_document(name));

drop policy if exists "vehicle_documents_insert" on storage.objects;
create policy "vehicle_documents_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'vehicle-documents'
    and (
      public.is_admin(auth.uid())
      or (
        public.is_inspector(auth.uid())
        and (storage.foldername(name))[1] = 'documents'
        and (storage.foldername(name))[2] = auth.uid()::text
      )
    )
  );

drop policy if exists "vehicle_documents_update_admin" on storage.objects;
create policy "vehicle_documents_update_admin" on storage.objects
  for update to authenticated
  using (bucket_id = 'vehicle-documents' and public.is_admin(auth.uid()))
  with check (bucket_id = 'vehicle-documents' and public.is_admin(auth.uid()));

drop policy if exists "vehicle_documents_delete" on storage.objects;
create policy "vehicle_documents_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'vehicle-documents'
    and (public.is_admin(auth.uid()) or owner = auth.uid())
  );
