# CLAUDE.md — XportACar Platform

## Project Overview
XportACar is a UAE-to-EU online car auction platform. UAE field teams inspect privately owned vehicles, list them in timed online auctions, and European companies bid on and purchase them. The platform handles the full lifecycle: inspection → listing → auction → payment → shipping.

## Tech Stack
- **Frontend (Web):** Next.js 15 (App Router), TypeScript, Tailwind CSS, shadcn/ui
- **Backend/DB:** Supabase (PostgreSQL, Auth, Realtime, Storage, Edge Functions)
- **Mobile (later):** React Native or Flutter — NOT in this phase
- **Payments (later):** Stripe Connect — NOT in this phase
- **Hosting:** Vercel
- **Language:** TypeScript everywhere

## Project Structure
```
xportacar/
├── src/
│   ├── app/                    # Next.js App Router pages
│   │   ├── (auth)/             # Auth pages (login, register, verify)
│   │   │   ├── login/page.tsx
│   │   │   ├── register/page.tsx
│   │   │   └── layout.tsx
│   │   ├── (buyer)/            # Buyer-facing pages
│   │   │   ├── marketplace/page.tsx
│   │   │   ├── vehicle/[id]/page.tsx
│   │   │   ├── auctions/page.tsx
│   │   │   ├── auction/[id]/page.tsx
│   │   │   ├── dashboard/page.tsx
│   │   │   ├── watchlist/page.tsx
│   │   │   └── layout.tsx
│   │   ├── (admin)/            # Admin panel pages
│   │   │   ├── dashboard/page.tsx
│   │   │   ├── vehicles/page.tsx
│   │   │   ├── vehicles/[id]/page.tsx
│   │   │   ├── auctions/page.tsx
│   │   │   ├── users/page.tsx
│   │   │   ├── finance/page.tsx
│   │   │   ├── inspections/page.tsx
│   │   │   └── layout.tsx
│   │   ├── layout.tsx          # Root layout
│   │   ├── page.tsx            # Landing page
│   │   └── globals.css
│   ├── components/
│   │   ├── ui/                 # shadcn/ui components
│   │   ├── layout/             # Nav, Footer, Sidebar
│   │   ├── marketplace/        # Vehicle cards, search, filters
│   │   ├── auction/            # Bid panel, timer, history
│   │   ├── admin/              # Dashboard widgets, pipeline
│   │   ├── vehicle/            # Gallery, specs, condition report
│   │   └── shared/             # Badges, avatars, loaders
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts       # Browser Supabase client
│   │   │   ├── server.ts       # Server Supabase client
│   │   │   ├── middleware.ts   # Auth middleware
│   │   │   └── types.ts        # Generated DB types
│   │   ├── utils.ts            # Helpers (formatCurrency, formatTime, etc.)
│   │   └── constants.ts        # App constants, enums
│   ├── hooks/
│   │   ├── useAuction.ts       # Real-time auction subscription
│   │   ├── useVehicles.ts      # Vehicle query hooks
│   │   └── useAuth.ts          # Auth state hook
│   ├── i18n/
│   │   ├── en.json
│   │   ├── de.json
│   │   ├── ar.json
│   │   ├── fr.json
│   │   └── index.ts            # i18n setup with next-intl
│   └── types/
│       └── index.ts            # Shared TypeScript types
├── supabase/
│   ├── migrations/
│   │   └── 001_initial_schema.sql
│   └── seed.sql                # Demo data for development
├── public/
│   ├── logos/
│   └── placeholder/
├── CLAUDE.md
├── .env.local.example
├── next.config.ts
├── tailwind.config.ts
├── tsconfig.json
└── package.json
```

## Database Schema (Supabase PostgreSQL)

### Core Tables

**profiles** — extends Supabase auth.users
- id (uuid, FK auth.users)
- role (enum: buyer, admin, inspector, superadmin)
- company_name (text, nullable)
- company_registration (text, nullable)
- phone (text, nullable)
- country (text, nullable)
- language (text, default 'en')
- kyc_status (enum: pending, verified, rejected)
- avatar_url (text, nullable)
- created_at, updated_at

**vehicles**
- id (uuid, PK)
- vin (text, unique)
- make (text)
- model (text)
- year (int)
- mileage_km (int)
- fuel_type (enum: petrol, diesel, hybrid, electric)
- transmission (enum: automatic, manual)
- drivetrain (text)
- engine (text)
- exterior_color (text)
- interior_color (text)
- body_type (text)
- first_registration (date)
- location_city (text, default 'Dubai')
- location_country (text, default 'UAE')
- status (enum: draft, inspection_scheduled, inspected, listed, in_auction, sold, payment_pending, paid, collected, shipped, delivered)
- seller_name (text)
- seller_phone (text)
- seller_email (text, nullable)
- inspector_id (uuid, FK profiles, nullable)
- inspection_date (timestamptz, nullable)
- inspection_notes (text, nullable)
- listed_price_eur (numeric, nullable)
- reserve_price_eur (numeric, nullable)
- buy_now_price_eur (numeric, nullable)
- created_at, updated_at
- created_by (uuid, FK profiles)

**vehicle_photos**
- id (uuid, PK)
- vehicle_id (uuid, FK vehicles)
- url (text)
- category (enum: exterior, interior, engine, undercarriage, documents, damage)
- sort_order (int)
- caption (text, nullable)
- created_at

**vehicle_damages**
- id (uuid, PK)
- vehicle_id (uuid, FK vehicles)
- location (text) — e.g. "Front Bumper", "Rear Right Door"
- description (text)
- severity (enum: cosmetic, minor, moderate, major)
- photo_url (text, nullable)
- created_at

**auctions**
- id (uuid, PK)
- vehicle_id (uuid, FK vehicles, unique)
- status (enum: scheduled, active, ended, sold, cancelled)
- start_time (timestamptz)
- end_time (timestamptz)
- starting_price_eur (numeric)
- reserve_price_eur (numeric, nullable)
- buy_now_price_eur (numeric, nullable)
- current_bid_eur (numeric, nullable)
- bid_count (int, default 0)
- winner_id (uuid, FK profiles, nullable)
- created_at, updated_at

**bids**
- id (uuid, PK)
- auction_id (uuid, FK auctions)
- bidder_id (uuid, FK profiles)
- amount_eur (numeric)
- is_proxy (boolean, default false)
- proxy_max_eur (numeric, nullable)
- created_at

**watchlist**
- id (uuid, PK)
- user_id (uuid, FK profiles)
- vehicle_id (uuid, FK vehicles)
- created_at
- UNIQUE(user_id, vehicle_id)

**notifications**
- id (uuid, PK)
- user_id (uuid, FK profiles)
- type (enum: outbid, auction_won, auction_ending, new_vehicle, payment_due, status_update)
- title (text)
- body (text)
- data (jsonb, nullable)
- read (boolean, default false)
- created_at

## Phase 1 — What Claude Code Should Build Autonomously

### PRIORITY ORDER (do these in sequence):

**Step 1: Project Scaffold**
- Initialize Next.js 15 with TypeScript, Tailwind, App Router
- Install and configure shadcn/ui (New York style, slate color)
- Install next-intl for i18n
- Create folder structure exactly as specified above
- Set up .env.local.example with NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY
- Create Supabase client files (browser + server)

**Step 2: Database Migration**
- Create the full SQL migration file at supabase/migrations/001_initial_schema.sql
- Include all tables, enums, indexes, and RLS policies
- Create seed.sql with 12 realistic UAE vehicles (Mercedes GLE, BMW X5, Porsche Cayenne, Range Rover Sport, Audi Q8, Toyota Land Cruiser, Lexus LX, Nissan Patrol, Mercedes S-Class, BMW 7 Series, Audi A8, Porsche Macan) with full specs, damage reports, and photos (use Unsplash URLs)
- Include 3 demo users (1 admin, 1 buyer, 1 inspector)
- Include 6 active auctions with bid history

**Step 3: Layout & Navigation**
- Root layout with language switcher (EN/DE/AR/FR)
- Buyer layout with top navigation: Logo, Marketplace, Auctions, My Bids, Watchlist, Profile
- Admin layout with dark sidebar: Dashboard, Vehicles, Auctions, Inspections, Users, Finance, Settings
- Mobile-responsive hamburger menu
- All nav links working with proper routing

**Step 4: Landing Page**
- Hero section with headline, subtitle, CTA buttons
- Stats bar (vehicles available, registered buyers, countries, auction cycles)
- Features grid (6 features with icons)
- How it works section (3 steps)
- CTA section
- Footer
- MUST look premium — reference the demo site we built

**Step 5: Marketplace Page**
- Search bar with text input
- Filter row: Make, Year, Price Range, Fuel Type, Body Type, Transmission
- Results count + sort dropdown
- Vehicle card grid (responsive, 3 columns desktop, 1 mobile)
- Each card: photo, title, specs tags, price, auction timer, bid count
- Clicking a card navigates to /vehicle/[id]

**Step 6: Vehicle Detail Page**
- Photo gallery with main image + thumbnail strip + prev/next navigation
- Vehicle title, subtitle (color, location)
- Specs grid (2 columns, all vehicle data)
- Condition report with severity badges
- "View Auction" CTA button

**Step 7: Auction Page**
- Full vehicle info on left
- Sticky bid panel on right:
  - Current bid (large)
  - Bid count + bidder count
  - Countdown timer (HH:MM:SS) — use real countdown logic
  - Bid input with +/- increment buttons
  - Place Bid button
  - Buy Now button
  - Bid history list
- Wire up Supabase Realtime subscription for live bid updates

**Step 8: Admin Dashboard**
- Stats cards row (Active Vehicles, Live Auctions, Monthly Revenue, Registered Buyers)
- Kanban pipeline (Scheduled → Inspected → In Auction → Sold)
- Recent activity table
- Dark theme

**Step 9: i18n**
- Create complete translation files for EN, DE, AR, FR
- All UI strings must use translation keys, never hardcoded
- Language switcher in nav that persists selection

**Step 10: Auth Pages**
- Login page (email + password)
- Register page (email, password, company name, country)
- Wire up to Supabase Auth
- Protected routes (marketplace = public, auction bidding = auth required, admin = admin role required)

## Design System

**Colors:**
- Primary Blue: #1570EF
- Dark Blue: #175CD3
- Light Blue: #EFF8FF
- Gray scale: #FCFCFD, #F9FAFB, #F2F4F7, #EAECF0, #D0D5DD, #98A2B3, #667085, #475467, #344054, #1D2939, #101828
- Green: #039855
- Red: #D92D20
- Orange: #DC6803

**Typography:**
- Font: Plus Jakarta Sans (import from Google Fonts)
- Headings: 800 weight
- Body: 400/500 weight
- Small: 600 weight

**Spacing:**
- Border radius: 8px default, 12px cards, 16px large cards
- Shadows: Use 5-level system (sm, default, md, lg, xl)
- Card borders: 1px solid #EAECF0

**Components to use from shadcn/ui:**
- Button, Input, Select, Badge, Card, Table, Tabs, Dialog, DropdownMenu, Sheet, Skeleton, Avatar, Separator

## Rules for Claude Code

1. ALWAYS use TypeScript, never plain JS
2. ALWAYS use server components by default, 'use client' only when needed (interactivity, hooks, browser APIs)
3. ALWAYS use the App Router, never pages directory
4. NEVER hardcode strings — use i18n translation keys
5. NEVER use placeholder/lorem ipsum text — use realistic car auction data
6. ALWAYS make components responsive (mobile-first)
7. Use Supabase client from lib/supabase/, never create new instances
8. Follow the exact folder structure specified above
9. Each component should be in its own file
10. Use proper TypeScript types, no 'any'
11. Seed data should look real — use actual car specs, realistic prices in EUR, actual Unsplash photo URLs

## Supabase grants rule (standing, effective 30 October 2026)

Supabase stops auto-granting Data API access to new tables in `public`. A table
created without grants exists but returns `permission denied` through supabase-js,
PostgREST and GraphQL — including on preview branches and after a local
`supabase db reset`.

**Every migration that CREATEs a table in `public` carries, in the same file:**
```sql
grant select on public.<table> to anon;
grant select, insert, update, delete on public.<table> to authenticated;
grant select, insert, update, delete on public.<table> to service_role;
```
- Omit the `anon` line for admin-only tables.
- This sits alongside existing RLS, `REVOKE` and `ALTER DEFAULT PRIVILEGES` work, not
  instead of it — grants open the Data API door, RLS still decides which rows a role sees.
- Start new migrations from `supabase/MIGRATION_TEMPLATE.sql`.
- Audit (2026-10-07): the 27 tables created by migrations 001–028 relied on the old
  automatic grant. **Fixed 2026-12-13 by `036_grants_backfill.sql`** (explicit grants,
  additive; verified by a fresh-database simulation). See `docs/MIGRATIONS.md` →
  "Grants audit".

## Brand assets rule (standing, effective 2026-10-09)

- App icons, adaptive icons, app favicons, splash images, the web favicon, PWA icons
  and `docs/app-store/*-icon-1024.png` are the **originals from before Step 6**,
  restored byte-for-byte on 2026-10-09 (from web 7be02cf, buyer 6b14a22, inspector
  767577d).
- The **only** approved logo change is the car-free logo
  `docs/brand/xportacar-logo-no-car.png` (original artwork with the car removed). It is
  used as `public/logos/xportacar-logo.jpg`, both apps' `assets/logo.jpg`,
  `public/og-image.png` and the emblem in `public/invoice-letterhead.pdf`.
- **Never regenerate, redraw, recolour or re-letter brand assets without showing Chase
  first.**

## Current state — App Store 1.0.2 live (checked 2026-10-15)

- **1.0.2 is live.** App Store Connect (read 2026-10-15): XportACar 1.0.2 (build 14) and
  XportACar Inspector 1.0.2 (build 11) are READY_FOR_SALE, both review submissions
  COMPLETE. They carry the original icons. 1.0.1 (Step 6 icons) was live from 2026-10-07.
  Details: `docs/app-store/SUBMISSION_CHECKLIST.md`.
- **OTA runtimes:** store binaries run 1.0.0, 1.0.1 and 1.0.2. Publish every OTA to each
  one (`docs/OTA_UPDATES.md` in both app repos).
- **App Review demo cleaned up (2026-10-15).** The demo listing (vehicle
  `5f4e3424-…`, "2019 Mercedes-Benz AMG GT C Roadster — Demo listing for App Review") and
  everything tied to it are deleted, Storage included; copies in `recovery_20261015_*`
  (7 tables, kept). Reviewers created nothing else; their logins (inspector@xportacar.com,
  chasebitz0613+appreview@gmail.com) are kept for future reviews. Production has **no
  vehicles** now. Invoice numbering is at (1, false): the first real invoice is
  **XPC-2026-000001**; any test purchase consumes a number, so reset it again afterwards
  while no invoice exists (re-checked on the evening of 2026-12-15 after the 046 follow-up:
  0 vehicles, 0 invoices, next XPC-2026-000001, the 15 original logins). A future App
  Review needs a new demo listing.
- **Landing mode stays ON** (`app_settings.landing_mode_enabled`) until Chase flips it.
- **ReFit** (`C:\Users\chase\projects\hardware-memory`): its `eas.json` `ascApiKeyPath`
  still points at `C:\Users\chase\AuthKey_A29TQJT273.p8`, which was deleted on
  2026-10-07, so ReFit's `eas submit` needs a new key path.

## Platform audit — December 2026 (13 Dec)

Full log, with every finding, fix, commit and check: `docs/audit/AUDIT_2026-12.md`.
What future work must know:
- **Pricing lives in three places that must move together:** `src/lib/distance.ts`
  (`PLATFORM_FEE_PCT` 2.9%, `PORT_FLAT_EUR` €4,500, `DOOR_PER_KM_EUR` €3.50, `TUV_EUR`
  €3,570), the buyer app's `src/lib/distance.ts` (same constants, used for its estimates)
  and the SQL `price_order()` (046; before, inline in `finalize_my_invoice()`), which
  prices every invoice: the buyer's `finalize_my_invoice()` and the admin's
  `admin_change_order()` both call it.
  `shipping_rates` only supplies the RoRo port list and transit days (prices in that
  table are ignored; /admin/settings shows prices read-only). No warehouse pickup or
  container option exists.
- **Migrations 035–040 applied** (inspector least privilege, grants backfill, seller
  documents hidden, city spellings, profile self-service lock, payment-proof/KYC
  integrity). `docs/MIGRATIONS.md` has each with its check grid.
- **Inspector signup goes through the server** (`/api/auth/register-inspector` +
  `/api/inspector/id-photo`, token-authorised); buyer signup through
  `/api/auth/register`. Both store the signup language on the profile.
- **Edge Functions:** `valuation-proxy` deleted (2026-12-13); `vin-decoder-proxy` answers
  inspectors/admins only and caps paid Vincario lookups at `VINCARIO_DAILY_CAP` (default
  20 per 24 h).
- **The audit's open items are done** (follow-up Part A, 13 Dec, approved by Chase): DB
  maintenance run (pg_net 119 MB → 1.6 MB, cron history 146,401 → 6,057 rows, daily
  cleanup job 4), Terms §7/§8, help and the App Store text (saved in
  `docs/app-store/*-metadata.md` for the next version, not submitted) offer only RoRo to a
  listed port or door-to-door, About pricing claim reworded, KYC retention (041).

## App test + order freeze — December 2026 (13–15 Dec)

Full log with every finding, screenshots, OTA IDs and open items:
`docs/audit/APP_TEST_2026-12.md`. Both apps were tested on Android emulators (5.5″ and
6.7″) in Expo Go, in all four languages, with the admin web alongside: seven full passes,
86 findings fixed, pass 7 found nothing. What future work must know:
- **Order freeze (migration 045, Chase 2026-12-15):** once the buyer has declared payment
  (`invoices.payment_confirmed_at`, set by the payment-proof upload) on a confirmed order
  (`shipping_method` set), the buyer can't change shipping, port, address or TÜV.
  - `finalize_my_invoice()` answers `ORDER_LOCKED`, and the trigger
    `trg_invoices_order_freeze` refuses order changes except from admins
    (`is_admin(auth.uid())`), the service role and direct database sessions.
  - Admins change a frozen order on the admin order page (`/admin/invoices/[id]`,
    **Change order**, migration 046): `admin_change_order()` prices it with the buyer's
    pricing; the preview shows the current and new totals, and the save writes only what
    was previewed (key of the stored and the new order, plus the new total; else
    `ORDER_CHANGED`) and logs `change_order` in `admin_audit_log`. Pending invoices only.
    "Verify payment received" pins the total on screen.
  - An order never confirmed before payment was declared can be confirmed once.
  - Web and app show it read-only and enable "Confirm payment" only for a saved order.
  - `finalizeInvoiceAndEmail()` returns `code`, so callers translate refusals.
  - **Declaring payment checks the order on screen** (P5-8): `orderKey()` (method, port,
    TÜV, address, total) is in `src/lib/invoice/orderKey.ts` and the buyer app's
    `src/lib/orderKey.ts`; the two must stay identical. The web's
    `submitPaymentProofAction` and the app's proof sheet refuse with `ORDER_CHANGED` when
    the stored order differs from the one shown when the dialog/sheet opened.
- **Screens keep what they show when a refresh fails (offline):** order, Purchases,
  Profile, marketplace (buyer); dashboard and Profile (inspector). Errors shown to users
  are translated only (`errorText()` in both apps' `src/lib/errorText.ts`; offline:
  `authErr.network`). Keep both rules in new screens.
- **Lists with tappable rows use `useScrollTapGuard`** (buyer app
  `src/lib/scrollTapGuard.ts`; marketplace, watchlist, purchases, filter chips). O-1's
  cause: a Back/Home gesture started during a fling reaches the list as a cancelled touch,
  React Native's Android ScrollView loses its "momentum end", and then swallows every tap
  until the next drag. Spread the guard on new FlatLists/ScrollViews with tappable content.
- **An unconfirmed order reopens with the choice made for it:** buyer app
  `src/lib/orderChoice.ts` (memory + SecureStore, the newest 8 orders, values kept under
  SecureStore's 2 KB), web sessionStorage `xpc:ship:<vehicleId>` (`ShippingOptions.tsx`).
  A confirmed order always shows what the database holds.
- **Migrations 041–046 applied:**
  - 041: KYC kept 5 years after deletion in `kyc_retained`, purged by the Edge Function
    `purge-kyc-retention`, cron job 5 at 03:41 UTC.
  - 042: seller documents in the private `vehicle-documents` bucket (the inspector app
    uploads there; galleries leave documents out; admins get signed URLs).
  - 043: `invoices.shipping_port`.
  - 044: buyers see their car while `picked_up` / `in_transit`.
  - 045: the order freeze.
  - 046: `price_order()` and the admin's `admin_change_order()`.
  - Check grids are in `docs/MIGRATIONS.md`.
- **Cron jobs:**
  1. close-expired-auctions
  2. notify-watchlist-matches
  3. notify-auctions-ending-soon
  4. cron-history-cleanup (03:17 UTC, history older than 7 days)
  5. purge-kyc-retention
- **Notifications are written in the recipient's language:** `src/lib/notifications/copy.ts`
  reads the web's `notif.*` keys. Admin-facing notifications stay English.
- **The vehicle page's total estimate includes the 2.9% fee** (web and app), like the
  invoice. Home page claims: no escrow, ports counted from `src/lib/ports.ts` (6), no
  "200-point inspection".
- **Testing route that sends nothing:**
  - A local `next start` against production (no `RESEND_API_KEY` in `.env.local`).
  - Test accounts created with the Admin API on `delivered+…@resend.dev` sink addresses.
  - Explicit `invoice_number` values on fixtures, so `invoice_number_seq` is never used.
  - Afterwards, delete everything and read back.
  - Emulators `XPC_Small_5_5in` / `XPC_Large_6_7in` with Expo Go 54.0.8. Run one Metro at
    a time. Expo Go can't show RTL mirroring or push notifications.
  - Typing into Android fields with adb: send the first character alone (the injected
    SHIFT can lag after a focus change), and never pipe a running test script into
    `Select-Object -First` (PowerShell stops it).
  - Touch timing on the emulator: `adb shell input motionevent DOWN|MOVE|UP|CANCEL x y`
    (~26 ms each) is fast enough to land a touch inside a fling; the emulator console's
    `event send` forwards no positions here.
- **Open:** nothing from testing; the seven items left after pass 7 were fixed and checked
  on screen on the evening of 15 Dec (`APP_TEST_2026-12.md` → "The seven open items").
  Remaining: the real-iPhone checks, and Simon's answer on the home page's "OEM service
  history check" claim.
- **Reports for Simon** (`docs/reports/`): `build.py` + `content.py` make the EN and DE
  PDFs (rules in memory: plain words, no dashes). DejaVu fonts go in `docs/reports/fonts/`
  (gitignored) or `REPORT_FONT_DIR`. Copies of the PDFs live on the OneDrive Desktop.

## Market prices, UAE vs EU (built dormant 2026-10-15)

- Every car page (web + buyer app) can show a "Market prices" card: UAE price from
  Dubizzle Motors via the Apify actor in `app_settings.market_prices_apify_actor`, EU price
  from Vincario vehicle market value (europe group). Looked up once per listing by the
  `market-prices` Edge Function when an admin publishes or relists; never on page view.
  Engine: `supabase/functions/_shared/marketPrices.ts` (tests:
  `npx tsx scripts/test-market-prices.ts`). Migration 034.
- **OFF** until Chase flips `app_settings.market_prices_enabled` on the admin
  Integrations page (`/admin/integrations`); the database refuses while a key is missing.
- **Never use Chase's keys for market prices.** Its keys live only in Vault
  (`market_vincario_api_key`, `market_vincario_secret_key`, `market_apify_token`), written
  only through the Integrations page. The VINCARIO_*/AUTODEV_API_KEY Edge secrets stay for
  VIN decoding (Vercel's AUTODEV_API_KEY/VALUATION_API_KEY were removed 2026-10-15).
  Launch-day move to Simon's accounts: `docs/integrations/KEY_SWAP_PROMPT.md`.
- When the UAE side has no data, the card shows the **seller's asking price**
  (`vehicles.price_aed`, the inspector's "Asking price") labelled as such. **Intentional**
  (Chase, 2026-10-15): Simon charges only the platform fee, no markup, so the ask is the
  listing price. The inspector wizard no longer pre-fills the asking price (the old auto.dev
  US "market estimate" was removed from all apps 2026-10-15).
- About €2 per car (Vincario €1.99 on the 100-lookup pack + Apify ≈ $0.05, capped at $0.10
  a run). No live paid lookup has been run yet. The privacy policy (section 5, updated
  2026-10-15) already names Vincario and Apify.

## Environment Variables Needed
```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
```

## Commands
```bash
# Start dev server
npm run dev

# Run migrations (after setting up Supabase CLI)
supabase db push

# Seed database
supabase db seed

# Generate types from database
supabase gen types typescript --local > src/lib/supabase/types.ts
```
