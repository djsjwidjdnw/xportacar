-- =====================================================================
-- 041_kyc_retention.sql — KYC records and files are kept for 5 years after
-- account deletion, privately, admin-only, then deleted automatically.
--
-- Before: delete_my_account() deleted the kyc_submissions rows and left the
-- files in the kyc-documents bucket with nothing pointing at them (kept
-- forever, unmanaged), while the privacy policy promised "5 years after the
-- last transaction". And while an account existed, its owner could delete or
-- overwrite their own KYC files (owner DELETE/UPDATE storage policies).
--
-- Now (approved by Chase, December 2026 follow-up):
--   * delete_my_account() moves the KYC record into public.kyc_retained
--     (identity + review decision + the submission rows) with
--     purge_after = deletion + 5 years; the files stay where they are, in the
--     private kyc-documents bucket.
--   * kyc_retained is admin-only (RLS: is_admin; no client writes).
--   * KYC files can be overwritten or deleted by admins only (owners keep read
--     and upload; both apps and the web upload through /api/kyc/upload with
--     the service role, so nothing legitimate used the owner paths).
--   * Files of accounts deleted before this migration (folders with no
--     profile) are registered too: deletion date from the audit log's
--     "account_self_deleted" row, else today.
--   * Purging after 5 years: Edge Function purge-kyc-retention (Storage API
--     for the files, then the record), run daily by pg_cron —
--     supabase/manual/20261213_purge_kyc_retention_cron.sql.
--
-- Additive except the replaced function and two storage policies. Rehearsed in
-- a rolled-back transaction, read back after applying.
-- =====================================================================

create table if not exists public.kyc_retained (
  id                 uuid primary key default gen_random_uuid(),
  former_user_id     uuid not null,
  former_email       text,
  former_name        text,
  kyc_status         text,
  kyc_reviewed_at    timestamptz,
  kyc_reviewed_by    uuid,
  submissions        jsonb not null default '[]'::jsonb,
  account_deleted_at timestamptz not null default now(),
  purge_after        timestamptz not null,
  created_at         timestamptz not null default now()
);

create unique index if not exists uq_kyc_retained_former_user on public.kyc_retained(former_user_id);
create index if not exists idx_kyc_retained_purge_after on public.kyc_retained(purge_after);

alter table public.kyc_retained enable row level security;

drop policy if exists "admins read retained kyc" on public.kyc_retained;
create policy "admins read retained kyc"
  on public.kyc_retained for select to authenticated
  using (public.is_admin(auth.uid()));

-- Data API grants (RLS still decides which rows each role sees). Admin-only:
-- no anon grant — and the live project still carries the old default ACL that
-- grants new public tables to anon, so revoke it explicitly.
revoke all on public.kyc_retained from anon;
grant select, insert, update, delete on public.kyc_retained to authenticated;
grant select, insert, update, delete on public.kyc_retained to service_role;

-- ---------------------------------------------------------------------
-- delete_my_account(): unchanged except the KYC block, which now archives.
-- ---------------------------------------------------------------------
create or replace function public.delete_my_account()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  uid   uuid := auth.uid();
  v_email text;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'not authenticated');
  end if;

  select email into v_email from public.profiles where id = uid;

  -- Audit trail BEFORE scrubbing (actor_id SET NULLs itself when the profile
  -- goes, but the note keeps the email for compliance).
  begin
    insert into public.admin_audit_log (actor_id, entity_type, entity_id, action, note)
    values (uid, 'profile', uid, 'account_self_deleted',
            'Account self-deleted: ' || coalesce(v_email, '(unknown)'));
  exception when others then null; -- never block deletion on audit failure
  end;

  -- Anonymize invoices (legal retention) — archive the email, drop the link.
  update public.invoices
     set archived_buyer_email = coalesce(archived_buyer_email, v_email),
         buyer_id = null
   where buyer_id = uid;

  -- Explicit deletes of the user's personal data (counter_offers uses
  -- bidder_id, not buyer_id). vehicle_valuations has no user column (shared
  -- cache) so there is nothing per-user to remove there.
  delete from public.bids                 where bidder_id = uid;
  delete from public.watchlist            where user_id  = uid;
  delete from public.notifications        where user_id  = uid;
  delete from public.counter_offers       where bidder_id = uid;

  -- KYC (AML retention): kept for 5 years after deletion, admin-only, then
  -- purged by purge-kyc-retention. The record moves to kyc_retained; the files
  -- stay in the private kyc-documents bucket.
  if to_regclass('public.kyc_submissions') is not null then
    if exists (select 1 from public.kyc_submissions where user_id = uid)
       or exists (select 1 from storage.objects o
                   where o.bucket_id = 'kyc-documents'
                     and (storage.foldername(o.name))[1] = uid::text) then
      insert into public.kyc_retained
        (former_user_id, former_email, former_name, kyc_status, kyc_reviewed_at,
         kyc_reviewed_by, submissions, account_deleted_at, purge_after)
      select uid, v_email, p.full_name, p.kyc_status::text, p.kyc_reviewed_at,
             p.kyc_reviewed_by,
             coalesce((select jsonb_agg(to_jsonb(k) - 'user_id' order by k.created_at)
                         from public.kyc_submissions k where k.user_id = uid), '[]'::jsonb),
             now(), now() + interval '5 years'
        from (select 1) one
        left join public.profiles p on p.id = uid
      on conflict (former_user_id) do update
        set submissions        = excluded.submissions,
            account_deleted_at = excluded.account_deleted_at,
            purge_after        = excluded.purge_after;
    end if;
    delete from public.kyc_submissions where user_id = uid;
  end if;

  -- These tables exist only after later migrations — guard each so the function
  -- applies cleanly regardless of which optional migrations are present.
  if to_regclass('public.saved_searches')       is not null then delete from public.saved_searches       where user_id = uid; end if;
  if to_regclass('public.push_tokens')          is not null then delete from public.push_tokens          where user_id = uid; end if;
  if to_regclass('public.inspector_applications') is not null then delete from public.inspector_applications where user_id = uid; end if;
  if to_regclass('public.automated_email_log')  is not null then delete from public.automated_email_log  where user_id = uid; end if;
  -- shipping_quotes.buyer_id is ON DELETE SET NULL (a business quote record) —
  -- detach rather than delete.
  if to_regclass('public.shipping_quotes')      is not null then update public.shipping_quotes set buyer_id = null where buyer_id = uid; end if;

  -- Inspector business data (vehicles they inspected, photos, damages) stays
  -- attached to the vehicle; vehicles.inspector_id / created_by are ON DELETE
  -- SET NULL, so deleting the profile detaches the inspector automatically.

  -- Finally remove the profile. This CASCADE-cleans any remaining
  -- profile-referencing rows and SET NULLs invoices/vehicles/audit references.
  delete from public.profiles where id = uid;

  return jsonb_build_object('ok', true, 'email', v_email);
end;
$function$;

-- ---------------------------------------------------------------------
-- KYC files: only admins may overwrite or delete them.
-- ---------------------------------------------------------------------
drop policy if exists kyc_documents_update_owner_or_admin on storage.objects;
drop policy if exists kyc_documents_update_admin on storage.objects;
create policy kyc_documents_update_admin on storage.objects
  for update to authenticated
  using (bucket_id = 'kyc-documents' and public.is_admin(auth.uid()));

drop policy if exists kyc_documents_delete_owner_or_admin on storage.objects;
drop policy if exists kyc_documents_delete_admin on storage.objects;
create policy kyc_documents_delete_admin on storage.objects
  for delete to authenticated
  using (bucket_id = 'kyc-documents' and public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------
-- Register KYC files of accounts deleted before this migration.
-- ---------------------------------------------------------------------
insert into public.kyc_retained (former_user_id, former_email, submissions, account_deleted_at, purge_after)
select f.uid,
       (select regexp_replace(l.note, '^Account self-deleted: ', '')
          from public.admin_audit_log l
         where l.entity_id = f.uid and l.action = 'account_self_deleted'
         order by l.created_at desc limit 1),
       (select jsonb_agg(jsonb_build_object('file_url', o.name, 'created_at', o.created_at) order by o.created_at)
          from storage.objects o
         where o.bucket_id = 'kyc-documents' and (storage.foldername(o.name))[1] = f.uid::text),
       f.deleted_at,
       f.deleted_at + interval '5 years'
  from (
    select d.uid,
           coalesce((select l.created_at from public.admin_audit_log l
                      where l.entity_id = d.uid and l.action = 'account_self_deleted'
                      order by l.created_at desc limit 1), now()) as deleted_at
      from (select distinct ((storage.foldername(o.name))[1])::uuid as uid
              from storage.objects o
             where o.bucket_id = 'kyc-documents'
               and (storage.foldername(o.name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') d
     where not exists (select 1 from public.profiles p where p.id = d.uid)
  ) f
on conflict (former_user_id) do nothing;
