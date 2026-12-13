-- =====================================================================
-- 040_proof_and_kyc_integrity.sql — payment proofs and KYC rows can only be
-- what the upload flows create.
--
-- 1. submit_payment_proof() (the buyer app's "confirm payment") stored the
--    client's list verbatim: any `url` — rendered as a link on the admin
--    invoice page, i.e. a phishing link labelled "Bank receipt.pdf" — any
--    `path` (another invoice's proof) and any filename; and it worked on a
--    paid, verified invoice, replacing the evidence after the admin checked
--    it. Now: pending, unverified invoices only; entries are rebuilt from
--    paths inside the invoice's own folder that exist in storage; at most 5;
--    EXECUTE for authenticated (and service_role) only.
-- 2. payment-proofs storage: the buyer could add, overwrite or delete proof
--    files at any time — also after verification. Now only while the invoice
--    is pending and unverified. Admin access unchanged.
-- 3. kyc_submissions: "users insert own kyc" admitted a row already
--    'approved', with reviewer fields, or pointing at another user's file.
--    Nothing inserts these as the user (both apps go through /api/kyc/upload
--    with the service role; the buyer app never wrote the table itself);
--    the policy now admits only a pending, unreviewed row for a file in the
--    user's own folder.
--
-- Additive: one function and four policies replaced; no rows touched.
-- Rehearsed in a rolled-back transaction, read back after applying.
-- =====================================================================

create or replace function public.submit_payment_proof(p_invoice_id uuid, p_urls jsonb, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auction  uuid;
  v_buyer    uuid;
  v_status   text;
  v_verified timestamptz;
  v_who      text;
  v_prefix   text := p_invoice_id::text || '/';
  v_clean    jsonb := '[]'::jsonb;
  v_path     text;
  e          jsonb;
begin
  select i.auction_id, i.buyer_id, i.status::text, i.payment_verified_at
    into v_auction, v_buyer, v_status, v_verified
    from public.invoices i
   where i.id = p_invoice_id and i.buyer_id = auth.uid();
  if v_buyer is null then return; end if;

  if v_status <> 'pending' or v_verified is not null then
    raise exception 'INVOICE_NOT_PENDING' using errcode = 'P0001';
  end if;

  if jsonb_typeof(p_urls) = 'array' then
    for e in select value from jsonb_array_elements(p_urls) limit 5 loop
      v_path := e->>'path';
      if v_path is not null
         and left(v_path, length(v_prefix)) = v_prefix
         and length(v_path) > length(v_prefix)
         and strpos(substr(v_path, length(v_prefix) + 1), '/') = 0
         and exists (select 1 from storage.objects o
                      where o.bucket_id = 'payment-proofs' and o.name = v_path) then
        v_clean := v_clean || jsonb_build_array(jsonb_build_object(
          'path',        v_path,
          'filename',    left(coalesce(nullif(btrim(e->>'filename'), ''), 'Payment proof'), 200),
          'uploaded_at', now()));
      end if;
    end loop;
  end if;
  if jsonb_array_length(v_clean) = 0 then
    raise exception 'NO_VALID_PROOF' using errcode = 'P0001';
  end if;

  update public.invoices
     set payment_proof_urls   = v_clean,
         payment_proof_note   = nullif(left(btrim(coalesce(p_note, '')), 2000), ''),
         payment_confirmed_at = coalesce(payment_confirmed_at, now())
   where id = p_invoice_id;

  select coalesce(p.company_name, p.full_name, p.email, 'A buyer') into v_who
    from public.profiles p where p.id = v_buyer;

  insert into public.notifications (user_id, type, title, body, data)
  select pr.id, 'status_update', 'Payment proof submitted',
         v_who || ' submitted payment proof for invoice ' || left(p_invoice_id::text, 8) || '.',
         jsonb_build_object('invoice_id', p_invoice_id, 'auction_id', v_auction)
    from public.profiles pr where pr.role in ('admin', 'superadmin');
end $$;

revoke execute on function public.submit_payment_proof(uuid, jsonb, text) from public, anon;
grant execute on function public.submit_payment_proof(uuid, jsonb, text) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- payment-proofs: the buyer writes only while the invoice is open.
-- ---------------------------------------------------------------------
drop policy if exists payment_proofs_insert_owner on storage.objects;
create policy payment_proofs_insert_owner on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'payment-proofs'
    and exists (
      select 1 from public.invoices i
       where i.id::text = (storage.foldername(name))[1]
         and i.buyer_id = auth.uid()
         and i.status = 'pending'
         and i.payment_verified_at is null
    )
  );

drop policy if exists payment_proofs_modify_owner_or_admin on storage.objects;
create policy payment_proofs_modify_owner_or_admin on storage.objects
  for update to authenticated
  using (
    bucket_id = 'payment-proofs'
    and (
      exists (
        select 1 from public.invoices i
         where i.id::text = (storage.foldername(name))[1]
           and i.buyer_id = auth.uid()
           and i.status = 'pending'
           and i.payment_verified_at is null
      )
      or public.is_admin(auth.uid())
    )
  );

drop policy if exists payment_proofs_delete_owner_or_admin on storage.objects;
create policy payment_proofs_delete_owner_or_admin on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'payment-proofs'
    and (
      exists (
        select 1 from public.invoices i
         where i.id::text = (storage.foldername(name))[1]
           and i.buyer_id = auth.uid()
           and i.status = 'pending'
           and i.payment_verified_at is null
      )
      or public.is_admin(auth.uid())
    )
  );

-- ---------------------------------------------------------------------
-- kyc_submissions: a user may only add an unreviewed row for their own file.
-- ---------------------------------------------------------------------
drop policy if exists "users insert own kyc" on public.kyc_submissions;
create policy "users insert own kyc" on public.kyc_submissions
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and reviewer_note is null
    and file_url like auth.uid()::text || '/%'
  );
