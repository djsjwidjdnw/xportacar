-- =====================================================================
-- 039_profile_self_service_lock.sql — users can edit their contact details,
-- never their role, verification state or profile e-mail.
--
-- Two holes, both proved live on 2026-12-13 with throwaway accounts:
--
-- 1. KYC self-approval. "users can update own profile" has no column limit and
--    026's trigger only guards `role`, so any buyer could PATCH
--    profiles.kyc_status = 'verified' (and kyc_reviewed_by/at, kyc_rejection_
--    reason …) on themselves; is_kyc_verified() — the gate of buy_now() and the
--    bids policy — then returned true.
--
-- 2. Self-made admin. delete_my_account() is callable straight through
--    PostgREST and deletes the profile row but (by design) not the auth user, and
--    "users can insert own profile" only checks id = auth.uid(); the role lock is
--    BEFORE UPDATE only. So any signed-up user could delete their profile and
--    INSERT a new one with role 'admin' (and kyc 'verified'): is_admin() → true,
--    full read/write on everything and the admin panel.
--
-- Fix:
--   * INSERT policy: a self-made profile may only be a buyer or inspector in
--     KYC 'pending' with no review fields (the handle_new_user trigger and server
--     code run without a user JWT and are unaffected).
--   * Trigger protect_profile_fields (BEFORE INSERT OR UPDATE): for a signed-in
--     caller who is not an admin, the verification fields (kyc_status,
--     kyc_reviewed_at, kyc_reviewed_by, kyc_rejection_reason, kyc_submitted_at,
--     kyc_is_business) and `email` keep their stored values on UPDATE (a stale
--     client re-sending old values can't fail), and on INSERT start as a fresh,
--     unverified profile. Role changes still raise (026).
--   Admins (is_admin) and server code (service role / no JWT: KYC upload route,
--   registration, admin review) keep full control.
--
-- Creates no table. Idempotent.
-- =====================================================================

drop policy if exists "users can insert own profile" on public.profiles;
create policy "users can insert own profile"
  on public.profiles for insert to authenticated
  with check (
    auth.uid() = id
    and role in ('buyer', 'inspector')
    and kyc_status = 'pending'
    and kyc_reviewed_at is null
    and kyc_reviewed_by is null
  );

create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Server code (service role, auth triggers, direct SQL) has no user JWT.
  if auth.uid() is null or public.is_admin(auth.uid()) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.role not in ('buyer', 'inspector') then
      raise exception 'Not allowed to choose this account role' using errcode = '42501';
    end if;
    new.kyc_status           := 'pending';
    new.kyc_reviewed_at      := null;
    new.kyc_reviewed_by      := null;
    new.kyc_rejection_reason := null;
    new.kyc_submitted_at     := null;
    return new;
  end if;

  -- UPDATE by the user themself: contact details yes, verification no.
  new.kyc_status           := old.kyc_status;
  new.kyc_reviewed_at      := old.kyc_reviewed_at;
  new.kyc_reviewed_by      := old.kyc_reviewed_by;
  new.kyc_rejection_reason := old.kyc_rejection_reason;
  new.kyc_submitted_at     := old.kyc_submitted_at;
  new.kyc_is_business      := old.kyc_is_business;
  new.email                := old.email;
  return new;
end
$$;

revoke all on function public.protect_profile_fields() from public, anon, authenticated;

drop trigger if exists trg_profiles_protect_fields on public.profiles;
create trigger trg_profiles_protect_fields
  before insert or update on public.profiles
  for each row execute function public.protect_profile_fields();
