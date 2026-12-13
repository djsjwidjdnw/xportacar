# Supabase migration history

Migrations live in `supabase/migrations/` and are applied in filename order.
Every migration is written to be **idempotent** (guards / `if not exists` /
`on conflict`), so re-running the full set is safe. The production project is
`klettmjnnttajdyajafn`.

`supabase/migrations/_APPLY_ALL_COMBINED.sql` concatenates them for a one-paste
apply in the SQL editor.

| # | File | What it does |
|---|------|--------------|
| 001 | `001_initial_schema.sql` | Core schema: enums (`user_role`, `vehicle_status`, `auction_status`, `photo_category`, …), tables `profiles`, `vehicles`, `vehicle_photos`, `vehicle_damages`, `auctions`, `bids`, `watchlist`, `notifications`; `handle_new_user` + `is_admin`/`is_staff` helpers; bid→auction counter trigger; RLS on every table; realtime on `bids`/`auctions`/`notifications`. |
| 002 | `002_phase2_features.sql` | Phase-2 tables: `counter_offers`, `invoices` (+ invoice-number sequence/trigger + auto-create-on-sold trigger, 5% fee), `saved_searches`, `shipping_quotes`, `kyc_submissions`, `push_tokens`; adds `bids.is_proxy` / `bids.proxy_max_eur`; RLS for all. |
| 003 | `003_platform_settings.sql` | `platform_settings` single-row config (fees, bid increments, inspector round-robin cursor). |
| 003 | `003_scale_indexes_rls.sql` | Extra indexes + RLS hardening for scale. (Two 003 files — both applied.) |
| 004 | `004_vehicle_valuations.sql` | `vehicle_valuations` cache table (server-side valuation caching, 7-day TTL). |
| 005 | `005_listing_workflow.sql` | Listing review workflow: `pending_review` / `changes_requested` statuses, `review_notes`, inspector-index cursor column. |
| 006 | `006_paint_thickness_enum.sql` | Adds `paint_thickness` value to the `photo_category` enum (inspector paint-gauge readings). |
| 007 | `007_production_updates.sql` | Production data/constraint touch-ups. |
| 008 | `008_payment_proof.sql` | Adds `invoices.payment_proof_urls` / `payment_proof_note` / `payment_verified_at`; `submit_payment_proof()` RPC (buyer uploads proof + notifies admins). |
| 009 | `009_payment_proofs_bucket.sql` | Creates the **private** `payment-proofs` Storage bucket (10 MB, PDF/PNG/JPEG) + per-invoice RLS (buyer owns their folder, admins read all). |
| 010 | `010_vehicle_photos_bucket.sql` | Creates the **public** `vehicle-photos` bucket (25 MB) explicitly + RLS so the inspector app (authenticated client) can upload. Fixes "Bucket not found" on inspection photo upload. |
| 011 | `011_market_spec.sql` | Adds `vehicles.market_spec` (e.g. "GCC Specs"), captured by the inspector app and shown on the specs grid. |
| 012 | `012_admin_audit_log.sql` | `admin_audit_log` table — records privileged admin edits (price/reserve/buy-now/end-time changes on live auctions, inspection re-opens). Staff-only RLS. |

## Recently applied (010–012)
These three were the last applied to production:

- **010** made the `vehicle-photos` bucket a real, policied bucket so inspector
  uploads work (previously created ad-hoc with no RLS).
- **011** added the `market_spec` free-text column for regional spec display.
- **012** introduced the admin audit log for live-listing edits and inspection
  re-opens.

## Applied 2026-10-07
- **031** `031_marketplace_mode.sql` — fixed-price marketplace: `app_settings.bidding_enabled` (false), `public.bidding_enabled()`, bids + counter_offers INSERT policies gated on it (`buy_now()` unaffected — SECURITY DEFINER, table owner), and re-applies the guarded `sync_vehicle_eur_from_aed()` that commit e57586f wrote into 015 but never applied. Creates no table. Rehearsed in a rolled-back transaction, applied, read back (cluster 7634664568297872568).
- **032** `032_invoice_writes_via_function.sql` — invoice money hole: drops "buyers update own invoices" (a buyer could PATCH their own `status`/`total_eur`), narrows "staff update invoices" (included inspectors) to "admins update invoices", and adds `public.finalize_my_invoice()` — SECURITY DEFINER, `search_path = ''`, EXECUTE for `authenticated` only — the buyer's one write path (shipping, address, extras, confirm) on their own pending invoice, re-pricing every euro amount in SQL (port of `serverShippingEur`/`serverPriceExtras`; 45/45 parity cases against the TS). Creates no table. Rehearsed with a negative control (old policy restored in the rolled-back transaction → the buyer PATCH succeeded), applied, read back.
- **033** `033_notifications_insert_lock.sql` — notifications insert hole: replaces "system inserts notifications" (`WITH CHECK (true)`, role public — anyone, even anon, could notify anyone) with "users insert own notifications" (`authenticated`, `user_id = auth.uid()`). Web admin actions and `notifyOutbid`, which notified other users from a user session, now write with the service role. The inspector app's on-device "Vehicle ready for listing" insert to admins (installed 1.0.0/1.0.1 builds) is now refused, so `trg_vehicles_notify_submitted` (inspected → pending_review, SECURITY DEFINER, `search_path = ''`) writes that same notice server-side — no inspector build needed. Creates no table. Rehearsed with a negative control (old policy back → buyer→other insert succeeded), applied after the web deploy, read back.

## Applied 2026-10-15
- **034** `034_market_prices.sql` — UAE vs EU market prices, built dormant. Adds `app_settings.market_prices_enabled` (false) and `app_settings.market_prices_apify_actor` (`memo23/dubizzle-search-listing-s-scraper`, swappable without a deploy); tables `vehicle_market_prices` (one row per car; anon/authenticated SELECT only for publicly visible cars — the same status list as the vehicles policy — admins read all, writes by the service role only), `market_price_lookups` (every Vincario/Apify/FX lookup with records + estimated cost; admin read) and `market_fx_rates` (the day's ECB rate, once a day; admin read). Keys live in Vault (`market_vincario_api_key`, `market_vincario_secret_key`, `market_apify_token`): `admin_set_market_price_key()` sets/replaces/clears and returns at most the last 4 characters, `admin_market_price_keys_status()` returns is_set + last 4 — both SECURITY DEFINER, `search_path = ''`, EXECUTE for `authenticated` only, raise unless admin/superadmin. `trg_app_settings_market_prices_guard` refuses `market_prices_enabled = true` while any key is missing; clearing a key switches it off. Creates three tables, each with its grants (revoke all from the API roles first, because the live default ACL still grants ALL). Rehearsed in a rolled-back transaction (45/45 checks: buyer, inspector, anon and service_role refused; no full key returned; switch guard; RLS per status), applied, read back (cluster 7634664568297872568).

## Applied 2026-12-13
- **035** `035_inspector_least_privilege.sql` — inspectors were "staff": inspector signup is open and auto-approved (013), and `is_staff()` counts inspectors, so any self-registered inspector could read every profile, invoice, KYC row, seller contact, counter offer, inspector application and status event, edit any visible vehicle (prices, status), create/edit listings (`auctions`), shipping rates and valuations, approve KYC rows, read other inspectors' ID documents and upload anywhere in the public `vehicle-photos` bucket. Now: every "staff" policy is "admin" (`is_admin` = admin, superadmin), and inspectors get only what the Inspector app does — read/update a vehicle assigned to or created by them while it is before listing (`draft`, `inspection_scheduled`, `inspected`, `pending_review`, `changes_requested`), insert a vehicle as their own in one of those statuses, and write that car's photos, damages, paint readings and seller contact (`inspector_can_edit_vehicle()`), read the seller contact of their own cars (`inspector_owns_vehicle()`), upload to `vehicle-photos` only under `<photos|documents|other|damages>/<uid>/`. New helpers `is_inspector()`, `inspector_owns_vehicle()`, `inspector_can_edit_vehicle()` (SECURITY DEFINER, `search_path = ''`); `is_admin`/`is_staff` get `search_path = ''`. Also: saved shipping quotes readable by their buyer/admins only (were public), the open anon INSERT on `prelaunch_signups` dropped (the API route writes with the service role), and `vehicle-photos` accepts raster images + JSON only. Creates no table. Rehearsed in a rolled-back transaction with a negative control (50 checks: before = the live hole, e.g. an inspector saw 18 profiles, 1 invoice, 3 KYC rows and could change a live listing's price; after = all refused, every inspector-app write still works, buyer/admin/anon unchanged, `invoice_number_seq` untouched), applied, read back with the same 50 checks.

- **043** `043_invoice_shipping_port.sql` — the order records the RoRo port the buyer chose. The vehicle page, the order page, the Terms, Help, About and the App Store text all offer RoRo shipping to Hamburg, Bremerhaven, Rotterdam, Antwerp, Genoa or Barcelona, but `finalize_my_invoice()` stored only `standard`, so an order for Genoa reached the PDF, the email and the admin as plain "standard" (Hamburg by default). New nullable column `invoices.shipping_port`; `finalize_my_invoice()` gains a last parameter `p_port` (default null) checked against the active RoRo routes in `shipping_rates` (anything else, or none, is Hamburg; door-to-door stores no port). Body otherwise byte-identical to 038 (verified against the live definition first), so pricing is unchanged; the old 10-argument signature is dropped (one PostgREST candidate) and callers that do not send the port keep working. Same SECURITY DEFINER, `search_path = ''`, EXECUTE for authenticated only. Creates no table. Rehearsed as the test buyer on a pending test invoice (rolled back): one 11-argument version, anon cannot execute; `rotterdam` → Rotterdam 68,812.50; unknown port → Hamburg; door-to-door Munich → no port, 770 km, 7,195, 71,507.50; no port → Hamburg; `' GENOA '` → Genoa; TÜV + Barcelona → 72,382.50; old positional call → Hamburg. Applied, read back (cluster 7634664568297872568). Live: app order with Genua + TÜV stored `standard` / `Genoa` / 72,382.50, PDF line "Standard Port Shipping (Genoa)".
- **042** `042_vehicle_documents_bucket.sql` — seller document photos (category `documents`: registration / Mulkiya, insurance, service book, door-jamb VIN plate) move to the new **private** bucket `vehicle-documents` (approved by Chase). 037 hid the rows, but the files stayed in the public `vehicle-photos` bucket, so anyone holding a URL could open a registration card. Now the Inspector app uploads every document-category photo to `vehicle-documents/documents/<uid>/…` and stores the authenticated URL (`…/object/authenticated/vehicle-documents/<path>`); admins see them through signed URLs (admin vehicle page), the inspector app signs its own thumbnails. Read (sign/list): admins, an inspector in their own `documents/<uid>/` folder, and the inspector who owns the vehicle a document row points at (`can_read_vehicle_document()`, SECURITY DEFINER, `search_path = ''`, not executable by anon); upload: admins or an inspector into their own folder; replace: admins; delete: admins or the uploader. Existing files are moved by `scripts/move-vehicle-documents.mjs` (Storage API move + row rewrite; re-runnable, idempotent). Creates no table. Rehearsed (26 checks before/after: bucket private, admin reads 4/4, inspector own folder 2, reassigned car readable by its new inspector, other inspectors/buyers/anon 0, uploads outside the own folder refused, inspector replace refused, anon cannot call the helper, buyers still get no document rows, public photo uploads unchanged), rolled back, applied, read back. Live move test (draft fixture, 2 rows + 1 unreferenced file): 3 moved, 2 rows re-pointed, a second run moved 0; origin answers 400 for the old public URLs and for the new path without a token, a signed URL returns the original bytes. Note: a public URL fetched before the move can stay in the CDN cache for up to 1 hour (`max-age=3600`). Production had no document rows; the only document files (3 orphans) were deleted under maintenance §5 the same day (copies in the private `recovery-20261213` bucket).
- **041** `041_kyc_retention.sql` — KYC records and files are kept for 5 years after account deletion, privately, admin-only, then deleted automatically (approved by Chase). New table `kyc_retained` (admin-only RLS; grants authenticated/service_role, anon revoked because the live default ACL still grants new tables to anon); `delete_my_account()` now moves the KYC record there (submissions snapshot, review decision, purge_after = deletion + 5 years) instead of deleting it, files stay in the private `kyc-documents` bucket; owners can no longer overwrite or delete their KYC files (admins only); KYC folders of accounts deleted earlier are registered (date from the audit log, else the apply date). Purge: Edge Function `purge-kyc-retention` (Storage API, then the record), daily via pg_cron (`supabase/manual/20261213_purge_kyc_retention_cron.sql`, job 5, 03:41 UTC). Creates one table with its grants. Rehearsed (23 checks before/after: owner delete/overwrite 1→0, reads/uploads unchanged, retained table admin-only, deletion flow archives 2 submissions with a 5-year purge date and keeps the files, backfill registers orphan folders and not live accounts), rolled back, applied, read back with the same checks. Live: purge job removed a due record + file and kept a not-due one; deletion through the deployed function kept the buyer's KYC record/file and removed the inspector's ID photo.
- **040** `040_proof_and_kyc_integrity.sql` — `submit_payment_proof()` (buyer app) stored the client's proof list verbatim (a `{url}` entry became a link on the admin invoice page; any `path`, even another invoice's; worked on a paid, verified invoice) and was executable by anon. Now: pending, unverified invoices only, entries rebuilt from files that exist in the invoice's own folder (max 5), `search_path = ''`, EXECUTE for authenticated/service_role. `payment-proofs` storage: the buyer may add, overwrite or delete only while the invoice is open; admins unchanged. `kyc_submissions` insert: pending, unreviewed, own folder only (no client inserts it — both apps use `/api/kyc/upload`). Creates no table. Rehearsed (29 checks before/after, rolled back, sequence untouched), applied, read back with the same 29 checks.
- **039** `039_profile_self_service_lock.sql` — two live holes on `profiles`: (1) "users can update own profile" had no column limit (026 only guards `role`), so any buyer could set their own `kyc_status = 'verified'` and pass `is_kyc_verified()` (buy_now, bids); (2) `delete_my_account()` is callable directly and deletes the profile but not the auth user, and "users can insert own profile" only checked `id = auth.uid()`, so any user could delete their profile and insert a new one with `role = 'admin'`. Now the INSERT policy allows only a buyer/inspector profile in KYC `pending` without review fields, and trigger `protect_profile_fields()` (BEFORE INSERT OR UPDATE, SECURITY DEFINER, `search_path = ''`) keeps `kyc_status`, `kyc_reviewed_at/_by`, `kyc_rejection_reason`, `kyc_submitted_at`, `kyc_is_business` and `email` unchanged when a signed-in non-admin updates their own row (and starts a self-made profile unverified). Admins and server code (no JWT) unaffected. Creates no table. Rehearsed (13 checks with a negative control: before, every abuse succeeded), applied, read back; live: the KYC self-update leaves `pending`, and delete-then-insert-as-admin is refused (42501).
- **038** `038_city_spellings.sql` — `finalize_my_invoice()` recreated from 032 with only `c_km_table` changed: local spellings of cities already in the table resolve to the same distance (münchen/munchen/muenchen, köln/koln/koeln, frankfurt am main, duesseldorf, bruxelles/brussel, geneve/genf). Before, a hand-typed "München" was priced at the German default (400 km, €5,900) instead of Munich's 770 km (€7,195). No distance or rate changed; the same keys were added to `src/lib/distance.ts` (web) and the buyer app's `src/lib/distance.ts`. Rehearsed: the live body matched 032 byte-for-byte (md5) first; 48 TS-vs-SQL parity cases (all table cities, spellings, capitals, unknown cities/countries, 3 geocoded addresses) — 48/48 equal after, 13 changed from the country default to the city distance; applied; live body md5 = file.
- **037** `037_hide_seller_documents.sql` — the Inspector app stores registration (Mulkiya), insurance, service-book and door-jamb VIN photos as `vehicle_photos` rows in category `documents` (files in the public `vehicle-photos` bucket), and the old read policy returned every photo of a listed car to anyone — the web vehicle page and the buyer app show all photos but paint_thickness, so the seller's registration card would reach every visitor. Now `documents` rows are visible to admins and the car's own inspector only (other photos still follow the vehicle). Also replaces `vehicle_photos_public_read` (anyone could list the bucket and enumerate `documents/<uid>/…`) with `vehicle_photos_staff_list` (admins anywhere, inspectors in their own `<prefix>/<uid>/` folder). Public image URLs (`/object/public`, `/render/image/public`) don't use these policies and keep working. Creates no table. Rehearsed (13 checks before/after), applied, read back; public photo + thumbnail still 200, anon list of the bucket now `[]`.
- **036** `036_grants_backfill.sql` — explicit Data API grants for the 27 tables that 001–028 created without any (see "Grants audit" below). No-op on the live project; a fresh database now works. Rehearsed as a fresh-database simulation (45 checks, 42501 before → success after), applied, grants read back.

## Grants rule (from 30 Oct 2026)
New tables in `public` are no longer auto-granted to the Data API. Every migration
that creates a table carries its `grant` lines in the same file — start from
`supabase/MIGRATION_TEMPLATE.sql`. The full rule is in `CLAUDE.md`.

### Grants audit (2026-10-07, read-only — nothing changed)
Live privileges come from the project's default ACL (`postgres` and `supabase_admin`
default-grant ALL on new `public` tables to `anon`, `authenticated`, `service_role`).
None of the creating migrations grants table privileges, so **every table below would
return `permission denied` on a fresh database** (preview branch, `supabase db reset`)
once the old automatic grant is gone:

| Migration | Tables relying on the automatic grant |
|---|---|
| 001 | profiles, vehicles, vehicle_photos, vehicle_damages, auctions, bids, watchlist, notifications |
| 002 | counter_offers, invoices, saved_searches, shipping_quotes, kyc_submissions, push_tokens |
| 003_platform_settings | platform_settings |
| 004 | vehicle_valuations, shipping_rates |
| 012 | admin_audit_log |
| 013 | inspector_applications |
| 015 | paint_thickness_readings |
| 016 | vehicle_status_events, automated_email_log |
| 019 | vin_decode_cache, vincario_usage_log |
| 025 | prelaunch_signups, app_settings |
| 028 | vehicle_sellers |

27 of 27 live `public` tables. All have RLS enabled.

**Fixed 2026-12-13 by `036_grants_backfill.sql`** (additive, no REVOKE, no policy
change; a no-op on the live project, which still holds the old default ACL). anon gets
SELECT on the marketplace tables (vehicles, vehicle_photos, vehicle_damages,
paint_thickness_readings, auctions, bids, shipping_rates, vehicle_valuations,
platform_settings, app_settings) and on profiles (anonymous bid history embeds
`bidder:profiles!bidder_id`; RLS returns no profile rows to anon); authenticated and
service_role get SELECT, INSERT, UPDATE, DELETE on all 27; `invoice_number_seq` and
`vincario_usage_log_id_seq` get USAGE for the roles that insert. Verified by simulating a
fresh database in a rolled-back transaction (REVOKE ALL from the API roles on the 27
tables, then 45 checks: every marketplace, buyer, inspector, admin and service-role path
answered 42501 before 036 and succeeded after it).

## Applying a new migration
Dashboard → SQL Editor → paste the file → Run. Or, with a Supabase PAT:
```bash
SUPABASE_PAT=sbp_... node scripts/apply-supabase.mjs   # see scripts/ for helpers
```
After a schema change, regenerate types:
```bash
supabase gen types typescript --project-id klettmjnnttajdyajafn > src/lib/supabase/types.ts
```
