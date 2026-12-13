-- =====================================================================
-- 036_grants_backfill.sql — explicit Data API grants for the 27 tables that
-- migrations 001–028 created without any (grants audit 2026-10-07,
-- docs/MIGRATIONS.md → "Grants audit").
--
-- Since 30 Oct 2026 Supabase no longer auto-grants new public tables to the
-- API roles. The live project still has the old default ACL (ALL to anon,
-- authenticated, service_role), so these tables work there, but on a fresh
-- database (preview branch, `supabase db reset`) every one of them would answer
-- "permission denied". This migration writes the grants down. On the live
-- project it changes nothing (every privilege below is already held).
--
-- Additive only: no REVOKE, no policy change. RLS still decides which rows a
-- role sees; these lines only open the Data API door.
--
-- anon gets SELECT where signed-out visitors read through the Data API — the
-- marketplace (vehicles, photos, damages, paint readings, listings, bids,
-- shipping rates, settings, valuations) — plus profiles, which anonymous bid
-- history embeds (bidder:profiles!bidder_id); RLS returns no profile rows to
-- anon. Admin-, owner- and service-only tables get no anon line.
-- Sequences used by inserts get USAGE for the roles that insert.
-- Idempotent (GRANT is).
-- =====================================================================

-- 001
grant select on public.profiles to anon;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;

grant select on public.vehicles to anon;
grant select, insert, update, delete on public.vehicles to authenticated;
grant select, insert, update, delete on public.vehicles to service_role;

grant select on public.vehicle_photos to anon;
grant select, insert, update, delete on public.vehicle_photos to authenticated;
grant select, insert, update, delete on public.vehicle_photos to service_role;

grant select on public.vehicle_damages to anon;
grant select, insert, update, delete on public.vehicle_damages to authenticated;
grant select, insert, update, delete on public.vehicle_damages to service_role;

grant select on public.auctions to anon;
grant select, insert, update, delete on public.auctions to authenticated;
grant select, insert, update, delete on public.auctions to service_role;

grant select on public.bids to anon;
grant select, insert, update, delete on public.bids to authenticated;
grant select, insert, update, delete on public.bids to service_role;

grant select, insert, update, delete on public.watchlist to authenticated;
grant select, insert, update, delete on public.watchlist to service_role;

grant select, insert, update, delete on public.notifications to authenticated;
grant select, insert, update, delete on public.notifications to service_role;

-- 002
grant select, insert, update, delete on public.counter_offers to authenticated;
grant select, insert, update, delete on public.counter_offers to service_role;

grant select, insert, update, delete on public.invoices to authenticated;
grant select, insert, update, delete on public.invoices to service_role;

grant select, insert, update, delete on public.saved_searches to authenticated;
grant select, insert, update, delete on public.saved_searches to service_role;

grant select, insert, update, delete on public.shipping_quotes to authenticated;
grant select, insert, update, delete on public.shipping_quotes to service_role;

grant select, insert, update, delete on public.kyc_submissions to authenticated;
grant select, insert, update, delete on public.kyc_submissions to service_role;

grant select, insert, update, delete on public.push_tokens to authenticated;
grant select, insert, update, delete on public.push_tokens to service_role;

-- 003_platform_settings
grant select on public.platform_settings to anon;
grant select, insert, update, delete on public.platform_settings to authenticated;
grant select, insert, update, delete on public.platform_settings to service_role;

-- 004
grant select on public.vehicle_valuations to anon;
grant select, insert, update, delete on public.vehicle_valuations to authenticated;
grant select, insert, update, delete on public.vehicle_valuations to service_role;

grant select on public.shipping_rates to anon;
grant select, insert, update, delete on public.shipping_rates to authenticated;
grant select, insert, update, delete on public.shipping_rates to service_role;

-- 012 (admin-only)
grant select, insert, update, delete on public.admin_audit_log to authenticated;
grant select, insert, update, delete on public.admin_audit_log to service_role;

-- 013
grant select, insert, update, delete on public.inspector_applications to authenticated;
grant select, insert, update, delete on public.inspector_applications to service_role;

-- 015
grant select on public.paint_thickness_readings to anon;
grant select, insert, update, delete on public.paint_thickness_readings to authenticated;
grant select, insert, update, delete on public.paint_thickness_readings to service_role;

-- 016
grant select, insert, update, delete on public.vehicle_status_events to authenticated;
grant select, insert, update, delete on public.vehicle_status_events to service_role;

grant select, insert, update, delete on public.automated_email_log to authenticated;  -- no policies: service role only
grant select, insert, update, delete on public.automated_email_log to service_role;

-- 019 (service role only; no policies)
grant select, insert, update, delete on public.vin_decode_cache to authenticated;
grant select, insert, update, delete on public.vin_decode_cache to service_role;

grant select, insert, update, delete on public.vincario_usage_log to authenticated;
grant select, insert, update, delete on public.vincario_usage_log to service_role;

-- 025
grant select, insert, update, delete on public.prelaunch_signups to authenticated;   -- admins read; the API route writes as service role
grant select, insert, update, delete on public.prelaunch_signups to service_role;

grant select on public.app_settings to anon;
grant select, insert, update, delete on public.app_settings to authenticated;
grant select, insert, update, delete on public.app_settings to service_role;

-- 028 (staff-only)
grant select, insert, update, delete on public.vehicle_sellers to authenticated;
grant select, insert, update, delete on public.vehicle_sellers to service_role;

-- Sequences behind inserts.
grant usage, select on sequence public.invoice_number_seq to authenticated, service_role;
grant usage, select on sequence public.vincario_usage_log_id_seq to service_role;
