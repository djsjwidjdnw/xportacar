# App test — December 2026 (Android emulators)

Started 2026-12-13, resumed 2026-12-14, closed 2026-12-15. Brief: "Audit follow-up +
hands-on app testing on Android emulator" (Part A: seven approved follow-ups to
[AUDIT_2026-12.md](AUDIT_2026-12.md); Part B: use both apps for real on a small and a
large phone, fix at the source, re-run, commit, repeat passes until one finds nothing
new). On 2026-12-15 Chase approved the one open decision, the order freeze (migration
045, [below](#order-freeze-after-payment-045-2026-12-15)). One Claude session, no
subagents. Later on 2026-12-15 a second brief ("finish everything") fixed the open W-20
and ran passes 5, 6 and 7 until one found nothing ([below](#passes-57-15-dec)). A third
brief that evening ("last items") built the admin "Change order" for a locked order
(migration 046) and fixed all seven open items, each checked on screen
([below](#follow-up-15-dec-evening-admin-order-change-and-the-open-items)).

Severity as in the audit: **High** (wrong money or documents, a broken core journey or
lost data), **Medium** (wrong behaviour with a workaround), **Low** (polish).
Screenshots are in [`app-test-2026-12/`](app-test-2026-12/). IDs B-1…B-43, W-1…W-14,
X-1 and O-1 are the ones used during testing (B-16, B-19, B-25, B-30 and B-32 were never
assigned); the later findings were logged by commit only and got B-44…, W-15… and R-…
in this report.

## Summary

- **Part A:** 7 of 7 done (migrations 041 and 042, DB maintenance, texts, German "Sie",
  invoice PDF, private seller documents).
- **Part B:** seven full passes on two emulators in English, German, French and Arabic,
  with the admin web alongside. **86 findings fixed:** 68 in passes 1 to 4 (44 in the
  buyer table, 19 inspector, 5 web-only, many shared between the apps and the web), then
  W-20 and 17 more in passes 5 and 6 ([P5-1…P5-13, P6-1…P6-4](#passes-57-15-dec)).
  **Pass 7 found nothing.** Each fix was re-checked on the emulator or the local web
  build; the commit messages record each check. Migrations 043 and 044 came out of
  passes 1 to 4.
- **Order freeze (045):** approved and done on 2026-12-15. Once the buyer declares payment,
  the order can no longer be changed except by an admin. This is enforced in the database
  and shown on the web and in the app. Since the evening of 15 Dec admins change a locked
  order from the order page, re-priced by the database (046).
- **Shipped:** web via Vercel. Buyer app: 4 OTA releases × 3 runtimes. Inspector app: 4
  releases × 3 runtimes ([IDs](#ota-updates)). Edge Functions `purge-kyc-retention` (new)
  and `close-expired-auctions` were deployed.
- **Open:** nothing found in testing. The seven small items left after pass 7 (O-1 among
  them, now root-caused) were fixed on the evening of 15 Dec ([open items](#open-items)).
  Things only a real iPhone can show are [listed](#needs-a-real-iphone); the home page's
  "OEM service history check" claim waits for Simon.
- **Test data:** all deleted. Production has 0 vehicles, listings and invoices, the 15
  original accounts, and the next invoice will be **XPC-2026-000001**
  ([cleanup](#test-data-and-cleanup)).

## Setup

- **Devices.** `XPC_Small_5_5in` (360×640 dp, 1440×2560 at 640 dpi, Android 16) and
  `XPC_Large_6_7in` (411×891 dp). Both run Expo Go 54.0.8 (SDK 54). Metro serves the buyer
  app on :8081 and the inspector app on :8082, one at a time: with Chrome and VS Code open,
  memory pressure broke bundle downloads when both ran.
- **Driving.** adb plus uiautomator scripts for taps, typing, IME actions and screenshots.
  Metro logs and logcat were watched. The gallery held real car photos in portrait and
  landscape, JPG, PNG and HEIC, including files over 10 MB, plus a PDF.
- **Web.** A local production build (`next start -p 3125`) against the production
  database, with no `RESEND_API_KEY` (so no e-mail is sent) and a throwaway
  `SIGNED_URL_SECRET`. The apps' `app.json` `webUrl` pointed at it during testing. That
  edit was never committed and was restored before every OTA. Admin flows were run on the
  same build.
- **Data.** Test buyers b1 and b2, inspector i1 and a test admin, all plus-addressed
  accounts. There were up to 25 test listings with photos. Chase confirmed no one could
  see the marketplace yet.
- **Expo Go limits.** RTL mirroring can't be shown, because Expo Go forces `allowRTL` from
  its own manifest; Arabic text itself renders correctly. Push notifications are off until a
  native build. Red/yellow developer toasts that appear in some screenshots (e.g. "TypeError:
  Network request failed") are Expo Go's developer overlay and don't exist in store builds.

## Part A — audit follow-up (approved by Chase)

| # | Task | What changed | Commits |
|---|------|--------------|---------|
| A-1 | DB maintenance (`docs/audit/2026-12_DB_MAINTENANCE_FOR_CHASE.sql`) | Run as written after the fingerprint check (cluster 7634664568297872568), with backups first: `recovery_20261213_cron_job_run_details`, `recovery_20261213_storage_objects` and the private bucket `recovery-20261213`. pg_net `_http_response` went from **119 MB → 1.6 MB** (198 rows). Cron history went from **146,401 rows (65 MB) → 6,057 rows (2.6 MB)**. New daily job **4 `cron-history-cleanup`** (03:17 UTC) deletes runs older than 7 days. | (SQL, no code) |
| A-2 | Terms §7/§8, help, App Store text: no warehouse pickup or container shipping | All four languages now describe RoRo to Hamburg, Bremerhaven, Rotterdam, Antwerp, Genoa or Barcelona, or door-to-door in the EU, plus optional TÜV. The non-existent transit insurance add-on is gone from Terms §8. App Store descriptions for the next version are in `docs/app-store/*-metadata.md` (not submitted). Buyer app payment text translated; a dead string naming "Bradshaw Automation" as beneficiary removed. | web e79f7ad · buyer 1fe7d20 |
| A-3 | About: pricing claim true while market prices are off | "Each car is listed at the seller's asking price; you pay that price plus our 2.9% platform fee and the shipping you choose, no hidden markup" (EN/DE/FR/AR). | web c10f349 |
| A-4 | KYC kept 5 years after account deletion | Migration **041**: `kyc_retained` (admin-only), with `delete_my_account()` moving the KYC record there (purge after 5 years). Files stay private. Owners can no longer delete or overwrite KYC files. Edge Function `purge-kyc-retention`, daily job **5** (03:41 UTC). The privacy policy §7, help §8, web and app deletion dialogs and the account-deleted e-mail all say the same thing. Live: a buyer deleted in the app kept its KYC record until 2031-12-13. | web 48af5ad · buyer b4d3475 |
| A-5 | German "Sie" in both apps | Buyer app 35 strings, inspector 43; a scan finds no du/dich/dir/dein or du-imperatives. | buyer 4e82c03 · inspector 8a6355b |
| A-6 | Invoice PDF: delivery address | A DELIVER TO block beside BILL TO for door-to-door orders, with letterhead, header and footer untouched. Umlauts and ß are kept (the sanitiser used to drop them). "Within 36 hours of winning" now reads "of your purchase". | web b44d02b |
| A-7 | Seller documents in a private bucket | Migration **042**: private `vehicle-documents` bucket, signed URLs for admins and the owning inspector; `scripts/move-vehicle-documents.mjs` moves existing files. The inspector app uploads documents there and signs its own thumbnails. Galleries leave documents out. Final sweep (2026-12-14): no document image is publicly reachable, and the 20 old public URLs answer with an error. The re-run of the move script moved one file and exposed a leak in the new retry path (W-17, fixed). | web 525a4e9 · inspector 460b2d5, 95cd52a · buyer 88769a2 |

## Part B — passes

| Pass | When | Where | Result |
|------|------|-------|--------|
| 1 | 13 Dec | 5.5″, mostly German: buyer (sign-in, KYC reject → re-submit with HEIC → approve, marketplace sort/filters/search/offline, vehicle page and report, buy with ports and door-to-door, invoice PDF, payment proof, timeline, password change, sign-out/in, account deletion); inspector (full wizard, all 30 photo slots, paint, damage, documents, kill and resume, edit after submit, submit for listing); admin web alongside. 6.7″ buyer screens, 130 % font and dark mode | B-1…B-43, W-1…W-14, X-1, web findings |
| 2 | 14 Dec | 6.7″ inspector, French and Arabic passes, password reset end to end, inspector upload with the network cut, ~10 instrumented O-1 attempts, Chase's decisions (B-22 fee, R-5 home claims, R-6 notifications, B-44 file names, B-13 greeting) | the five decisions done; new and fixed: B-45…B-49, W-15, W-16, W-17, W-19 (and W-9 from pass 1); B-53 (order freeze) needed Chase's decision |
| 3 | 14 Dec | English on the 5.5″, both apps, submit for listing | 2 findings (card separator, payment block on paid orders), fixed |
| 4 | 14 Dec | English on the 5.5″: sort, watchlist, profile, password sheet, sign-out/in, registration, purchases, inspector dashboard, walk-in wizard, profile | 1 finding (current-password eye), fixed; nothing else |
| — | 14 Dec | After the passes: A-7 sweep, then re-testing its fix | W-17 (retried documents to the public bucket), W-18 (Edit on listed cars), both fixed and checked on the emulator |
| 5 | 15 Dec | 5.5″, English then German, hardest on the order freeze, port save, 36-hour banner, Confirm payment gate and offline errors: inspector sign-up to listing (offline photo, kill, resume), buyer sign-up with KYC, reject → re-send offline/online, buy, web and app on the same order, proof uploads, delivery steps, offline Watchlist/Profile/order/proof, password change | 13 findings (P5-1…P5-13), fixed, plus W-20 |
| 6 | 15 Dec | 5.5″ German and French, then the 6.7″ in Arabic: inspector wizard in German (offline photo across a force-stop), buyer sign-up in French, verification while on the car page, the order guard on web and app in French/German/Arabic, too many files, password reset, account deletion; inspector offline dashboard and profile in Arabic | 4 findings (P6-1…P6-4), fixed |
| 7 | 15 Dec | 6.7″ in English, full run of the three apps after the pass-6 fixes (inspector to listing, admin publish and lifecycle, buyer sign-up to deletion) | **nothing found** |

Verified and fine without a fix (examples): a double tap on "Submit proof" submits once; a
12 MB file is refused with a translated message; a HEIC photo arrives as JPEG (122,243
bytes); the 2.9 % fee, shipping and TÜV match across the app, web, PDF and database (e.g.
€72,382.50 and €176,826.00 orders); every admin change (payment verified, picked up, in
transit, delivered) shows in the app without a restart (after B-40); a changed password
and a reset password both sign in; large font and dark mode stay readable (after B-42).

## Findings

### Buyer app (`xportacar-mobile`)

| # | Sev | Screen | Finding | Cause → fix | Commit |
|---|-----|--------|---------|-------------|--------|
| B-1 | High | Login, register, all forms | On the 5.5″ phone the keyboard covered the password field and Sign in, and scrolling closed the keyboard, so the form couldn't be completed while typing | Android edge-to-edge (SDK 54) doesn't resize the window; `KeyboardAvoidingView` "height" + `keyboardDismissMode` on-drag → `KeyboardAwareScroll` pads by the part of the screen the keyboard covers (measured) plus a margin, and keeps the keyboard open while scrolling (iOS path unchanged) | 0f8ab5b (inspector 7da86ad) |
| B-2 | Low | Every keyboard screen | A 42 dp grey band stayed at the bottom after the keyboard closed | the "height" avoider kept the navigation-bar inset → padding returns to 0 | 0f8ab5b |
| B-3 | Low | All forms | The keyboard's Next/Go/Done did nothing | `returnKeyType`/`onSubmitEditing` never set → fields chained per form (login, register, profile, reset) | 0f8ab5b, b4becb5 |
| B-4 | Low | Password fields | Gboard opened in capitals | default autoCapitalize → none, autoCorrect off | 0f8ab5b, b4becb5 |
| B-5 | Medium | Login | Sign-in errors were Supabase's English text in every language | raw `error.message` → `lib/authErrors`, `authErr.*` in EN/DE/FR/AR | 0f8ab5b (inspector 7da86ad) |
| B-6 | Medium | First launch | The device language was ignored and the language couldn't be changed before signing in | provider defaulted to "en" → device language fallback and a language row on the login screen | 0f8ab5b (inspector 7da86ad) |
| B-7 | — | (withdrawn) | Reset modal pushed off screen: my own regression, caught before commit | — | — |
| B-8 | Medium | Purchases, Watchlist, Profile, Login, Register | Titles sat under the status bar, and scrolled content ran behind the clock | edge-to-edge screens without a header had no top inset → navigator gives them the status-bar inset | b4becb5 (inspector 7da86ad) |
| B-9 | Low | KYC, proof and wizard pickers | Yellow box: `ImagePicker.MediaTypeOptions` deprecated | old API → `mediaTypes` | 252175e, fdc5873 (inspector 7da86ad) |
| B-10 | Low | Marketplace | With nothing listed: "No matches · No vehicles match your search" | one empty state for both cases → "No vehicles for sale right now" | b4becb5 |
| B-11 | Low | Profile | Footer said "v1.0.0" on every build | hard-coded → running version + OTA update id | b4becb5 (inspector 7da86ad) |
| B-14 | Medium | Marketplace | Loaded once: a listing published or sold meanwhile stayed hidden until a manual pull | → refresh when the tab is shown again and on return to the foreground (at most every 30 s) | 51b2e15 |
| B-15 | Medium | Marketplace | Offline, a refresh emptied the list: "No vehicles for sale · 0 for sale" | → the last list stays with a "Couldn't refresh" banner; a cold start offline shows "Couldn't load vehicles" | 51b2e15 |
| B-18 | Medium | Filter sheets (and every form in a scroll view) | The first tap after typing was swallowed (Year sheet: Apply needed two taps) | scroll containers used `keyboardShouldPersistTaps="never"`; Modals count as their children → "handled" on every scroll view that holds inputs | 92385fd |
| — | Low | Make filter, Year hints | Makes in character-code order ("BMW" before "Bentley"); year hints fixed at 2018–2024 | → `localeCompare`; hints from six years ago to this year | 2a7f11e |
| B-20 | Medium | Search | Gboard autocorrect turned "WMX19" into "AM 10" on space or search | → autoCorrect, spell check and autofill off | 25f2f31 |
| B-21 | Low | Vehicle page | "Selenite Grey · · Dubai, UAE" when a colour is missing | → only present parts joined | 6b62fa7 |
| B-22 | Medium | Vehicle page | The total estimate left out the 2.9 % platform fee, so the invoice came out 2.9 % higher (Chase's decision, 14 Dec) | → the estimate adds and names the fee, like the invoice | e53b2d9 (web 9c55797) |
| B-23 | Low | Inspection report | "Inspector: XportACar · 44d50cba" (start of the inspector's user id) | → "XportACar field team" | 6b62fa7 |
| B-24 | Medium | Vehicle page | Specs lacked drivetrain, engine, market spec (GCC/US/EU, key for an EU import) and first registration | not selected → added with labels | 3163837 |
| B-26 | Low | Report, profile | Dates always English ("Member since December 2026") | en-GB → UI language (`lib/intl.ts`) | f2a1299 |
| B-27 | Medium | Cards, vehicle page, order | "€4,500" in German reads as four and a half euros; mileage "41,250 km" | → prices, €/km rate and mileage in the UI language ("62.500 €", "14.300 km") | f2a1299 |
| B-28 | Low | Ports, door-to-door country picker | "Hamburg, Germany" in German; English country names | Hermes has no `Intl.DisplayNames` → country table in EN/DE/FR/AR | d275214 |
| B-29 | Low | Profile | Role badge "Buyer" in every language | raw role → `profile.role_*` | 0de8c7c |
| B-33 | High | Order | Door-to-door + TÜV chosen on the vehicle page were dropped: the order opened on Hamburg, no TÜV | → the vehicle page passes its choice; a confirmed order still wins | 252175e (web f63f960) |
| B-34 | High | Order | Six RoRo ports offered everywhere, but the order knew only Hamburg and the chosen port never reached the invoice, PDF, e-mail or admin | → six ports on the order; migration **043** stores `invoices.shipping_port` | 252175e (web f63f960) |
| B-36 | Medium | Purchases | In German the card cut the title to "2019 M…" and broke the status badge mid-word | → chevron instead of the label; two-line title | f8d0c11 |
| B-37 | Medium | Order, door-to-door address | The street field and its suggestions were behind the keyboard | plain ScrollView → keyboard-aware | 252175e |
| B-38 | Low | Address suggestions | A typed house number was dropped, and numbers came first ("1 Leopoldstraße") | → street then number (except GB, IE, FR, LU); a typed number is kept | 3941ffe (web 93aa6c6) |
| B-39 | Low | Payment proof sheet | German title ran under the close icon; "PDF / Datei hinzufügen" cut off | → both wrap | 252175e |
| B-40 | Medium | Order | Admin changes (payment verified, picked up, in transit, delivered) appeared only after leaving the screen | loaded once → refresh on focus and foreground (at most every 20 s), keeping the buyer's unsaved choice | 972d3e4 |
| B-41 | High | Purchases, order | From "picked up" until "delivered" the buyer's car, its photos and damages vanished ("—", "no longer available") | the vehicles SELECT policy lacked `picked_up`/`in_transit` → migration **044** | web 6c2f53a |
| B-42 | Low | Tab bar | "Marketpla…" at 130 % system font | → labels shrink to fit (down to 75 %) | fc28720 |
| B-43 | Low | Change password | Fields not chained; Save under the keyboard | → Next, Next, Go saves; autocorrect off | 688e1bb |
| X-1 | Medium | Sign-in (both apps) | "Value being stored in SecureStore is larger than 2048 bytes" — may throw in a future SDK | the session is larger → stored in chunks; old sessions still read | 524ffdc (inspector dc6afc9) |
| B-44 | Low | KYC, payment proof | Photos picked on Android were listed as "39.jpg" (the MediaStore id) to buyers and admins (Chase, 14 Dec) | → "photo-2026-12-14-194452.jpg"; real names kept | 2226998 |
| B-45 | Low | Register, profile | Country hint "Germany" in every language | → translated | adb9e34 |
| B-46 | Medium | Vehicle page, shipping options | German door-to-door title broke mid-word ("Haus-zu-Haus-Lieferu/ng"), subtitle cut before "30–45 Tage"; TÜV row hid "deutsche Zulassungsdokumente" | price column squeezed the text → price under the text, three-line subtitles | 621c6e3, 961b2fa |
| B-47 | Medium | Sign-in (both apps) | A language picked on the sign-in screen was lost after a restart, and e-mails stayed in the old language | never saved to the profile → saved on a real sign-in; otherwise the profile's language applies at once | 9a216ec (inspector a2a1b08) |
| B-48 | Medium | Vehicle page specs | Market spec and drivetrain in English in every language ("GCC Specs", "AWD") | stored canonical English / free text → shared label table ("Allradantrieb (AWD)") | f0a8a43 (web 56504e1) |
| B-49 | Low | Order (paid) | After delivery the paid card still promised updates "as your vehicle is collected and shipped" | → delivered wording | 99c2c49 (web b2557e1) |
| B-50 | Low | Marketplace cards | " · Dubai" when the car has no colour | fixed separator → present parts only | a3f18cf (web 22f52f1) |
| B-51 | Medium | Order (paid) | Payment instructions and a payment summary to share stayed on a paid, delivered order | → shown only while the invoice is pending | 6a7cc6c (web 2693af1) |
| B-52 | Low | Change password | "Current password" had no show/hide eye | → same eye as the other two | f816714 |
| B-53 | High | Order | After declaring payment the buyer could still change port, door-to-door or TÜV until verification | → the [order freeze](#order-freeze-after-payment-045-2026-12-15) (045) | 4b0f25b (web e44187e) |

Also in the buyer app: seller documents are left out of the gallery (A-7, 88769a2), and the
account-deletion dialog states the KYC retention (A-4, b4d3475).

<table>
<tr><th>B-1 before / after</th><th>B-8 before / after</th><th>B-10 before / after</th></tr>
<tr>
<td><img src="app-test-2026-12/b003-login-email-kb.jpg" width="150"> <img src="app-test-2026-12/b021-password-next-v6.jpg" width="150"></td>
<td><img src="app-test-2026-12/b062-purchases-empty.jpg" width="150"> <img src="app-test-2026-12/b065-purchases-fixed.jpg" width="150"></td>
<td><img src="app-test-2026-12/b058-after-signin.jpg" width="150"> <img src="app-test-2026-12/b064-mkt-empty-fixed.jpg" width="150"></td>
</tr>
<tr><th>B-6 / B-5 (German, after)</th><th>B-15 offline (after) · B-24 specs (after)</th><th>B-27 · B-28 before → after (with B-34)</th></tr>
<tr>
<td><img src="app-test-2026-12/b023-first-launch-de.jpg" width="150"> <img src="app-test-2026-12/b025-wrong-pw-de.jpg" width="150"></td>
<td><img src="app-test-2026-12/b102-offline-banner.jpg" width="150"> <img src="app-test-2026-12/b137-specs-a.jpg" width="150"></td>
<td><img src="app-test-2026-12/b143-de-card-price.jpg" width="100"> <img src="app-test-2026-12/b144-de-shipping.jpg" width="100"> <img src="app-test-2026-12/b173-order-ports.jpg" width="100"></td>
</tr>
<tr><th>B-36 before / after</th><th>B-37 before / after</th><th>B-39 before / after</th></tr>
<tr>
<td><img src="app-test-2026-12/b171-purchases-again.jpg" width="150"> <img src="app-test-2026-12/b172-purchases-fixed.jpg" width="150"></td>
<td><img src="app-test-2026-12/b189-addr-suggestions.jpg" width="150"> <img src="app-test-2026-12/b191-addr-visible.jpg" width="150"></td>
<td><img src="app-test-2026-12/b193-proof-sheet.jpg" width="150"> <img src="app-test-2026-12/b200-proof-sheet-fixed.jpg" width="150"></td>
</tr>
<tr><th>B-41 in transit (after) · B-11 version (after)</th><th>B-42 before / after (130 % font)</th><th>B-29 (e-mail blurred) · B-44 file name (e-mail blurred)</th></tr>
<tr>
<td><img src="app-test-2026-12/b205-timeline-in-transit.jpg" width="150"> <img src="app-test-2026-12/L011-after-delete.jpg" width="150"></td>
<td><img src="app-test-2026-12/b220-font13-dark-market.jpg" width="150"> <img src="app-test-2026-12/b224-font13-tabs-fixed.jpg" width="150"></td>
<td><img src="app-test-2026-12/L009-de-profile-badge.jpg" width="150"> <img src="app-test-2026-12/L-b2-reg-photo2.jpg" width="150"></td>
</tr>
<tr><th>B-22 fee in the estimate (and B-46 before) · B-46 after</th><th>B-46 TÜV after · B-48 Arabic specs</th><th>B-50 before · B-49 + B-51 after</th></tr>
<tr>
<td><img src="app-test-2026-12/L-b2-estimate.jpg" width="150"> <img src="app-test-2026-12/L-b2-door-after.jpg" width="150"></td>
<td><img src="app-test-2026-12/S2-de-tuv-stacked.jpg" width="150"> <img src="app-test-2026-12/S2-ar-specs2.jpg" width="150"></td>
<td><img src="app-test-2026-12/S3-audi-card.jpg" width="150"> <img src="app-test-2026-12/S3-order-paid-end.jpg" width="150"></td>
</tr>
<tr><th>B-52 after</th><th>A-4 deletion sheet (German)</th><th>B-53 before (French: port still selectable after declaring payment)</th></tr>
<tr>
<td><img src="app-test-2026-12/S4-pw-eye.jpg" width="150"></td>
<td><img src="app-test-2026-12/L010-delete-sheet.jpg" width="150"></td>
<td><img src="app-test-2026-12/S2-fr-order-ship-tap.jpg" width="150"></td>
</tr>
</table>

### Inspector app (`xportacar-inspection`)

| # | Sev | Screen | Finding | Cause → fix | Commit |
|---|-----|--------|---------|-------------|--------|
| W-1 | High | Wizard, kill and resume | Killing the app mid-inspection lost every photo (0 of 30 after resume; uploads orphaned) | the draft held text fields only → draft stores every uploaded photo, document, extra, damage and gauge photo; after a kill: 30 of 30 | a5a1b84 |
| W-2 | High | Edit after submit | 0 of 30 photos loaded; a re-submit needed 30 new photos and inserted every row again | → media load into their slots; re-submit keeps unchanged rows, drops replaced ones, adds new ones | a5a1b84 |
| W-3 | Medium | Documents step | Tiles showed "uploaded" before the upload finished | → upload state like photo tiles | a5a1b84 |
| W-4 | Medium | Wizard with keyboard | Only one field visible | → small margin for this form; step buttons hidden while typing (Android) | a5a1b84 |
| W-5 | Low | Selects, picker, dashboard | 15 icons rendered as plain circles (chevron, search, VIN, mileage, …) | missing glyphs in the SVG set → drawn; audit finds none missing | 05b8186 |
| W-6 | Low | Wizard step change | A new step opened mid-page | → each step starts at its top | a5a1b84 |
| W-8 | Low | Photo sections | Interior showed a checkmark (looked done), Engine a price tag | → neutral section icons | 05b8186 |
| W-9 | Low | Stepper | Every passed step showed a tick ("Photos" done at 0 of 30) | → a passed step that still blocks submission keeps its number on an orange ring | 82a62bb |
| W-10 | Medium | Damage sheet | Severity and note were lost when the keyboard opened or closed, and when "Take damage photo" was used | state reset on every parent render → kept | a5a1b84 |
| W-11 | Medium | Damage sheet | Android Back with the keyboard open threw the input away | → Back saves, Cancel discards | a5a1b84 |
| W-12 | Low | Paint | "READING (MM)": µm uppercased | → unit outside the uppercase style | a5a1b84 |
| W-13 | Low | Dashboard | Nothing shown after submitting until a manual refresh | → reloads on focus | a5a1b84 |
| W-14 | Medium | Storage | Replaced photos stayed in Storage | → removed after a successful submit | a5a1b84 |
| B-13 | Low | Dashboard | The greeting showed the account's e-mail | → the inspector's name (e-mail only if no name) | 27797c8 |
| W-15 | Medium | Dashboard | Delivered cars dropped out of "Completed" (total 1 instead of 2; BMW X5 "0 photos", no date) | status list stopped at sold → every status after the inspection, labels for picked up / in transit | cfe8e71 |
| W-16 | Low | Dashboard, wizard | Dates and numbers en-GB in every language ("13 Dec 2026" in German); mileage hint "42 000"; "Versicherungsunterlag-en" | → app language ("13. Dez. 2026"); label "Versicherung" | 687c467, aaf8edd |
| W-17 | High | Wizard submit | A photo whose upload failed (no signal) counted as taken, then vanished from the saved inspection; a paint reading lost its photo | → submit retries every capture still only on the phone and stops with "N photo(s) could not be uploaded … nothing has been saved yet" if any fails. The first version of the retry sent registration and VIN-plate photos to the public bucket; the A-7 sweep caught it (one test file, moved) and 95cd52a uses the take-photo rule | c0f7688, 95cd52a |
| W-18 | Medium | View inspection | "Edit" was offered on a listed car, and saving failed with a raw "row-level security policy" error | → Edit only while the inspection is open; otherwise "Read-only: this car is already listed or sold. Ask an admin for changes." | 3a06255 |
| W-19 | Low | Review | French summary label broke mid-word ("DOMMAG/ES") | → labels shrink to one line | ef2eeb6 |

Also in the inspector app: German "Sie" (A-5, 8a6355b), documents to the private bucket (A-7,
460b2d5), the keyboard and sign-in fixes shared with the buyer app (7da86ad) and the
SecureStore chunks (dc6afc9). Inspector commits 27797c8, cfe8e71 and a2a1b08 don't build on
their own (a staging tool placed a few lines wrongly; each next commit fixed it). The tip
builds and is what shipped.

<table>
<tr><th>W-1 before / after</th><th>W-10/W-11 · W-12</th><th>W-9 after</th></tr>
<tr>
<td><img src="app-test-2026-12/i049-after-kill-photos-lost.jpg" width="150"> <img src="app-test-2026-12/i051-after-kill-photos-kept.jpg" width="150"></td>
<td><img src="app-test-2026-12/i069-damage-saved-on-back.jpg" width="150"> <img src="app-test-2026-12/i086-paint-label.jpg" width="150"></td>
<td><img src="app-test-2026-12/L-insp-wiz-w9-after.jpg" width="150"></td>
</tr>
<tr><th>B-13 before (e-mail blurred) / after (and W-15 before)</th><th>W-15 after · W-16 German date</th><th>W-17 · W-18</th></tr>
<tr>
<td><img src="app-test-2026-12/i017-dashboard.jpg" width="150"> <img src="app-test-2026-12/L-insp-resume-3.jpg" width="150"></td>
<td><img src="app-test-2026-12/L-insp-resume-5.jpg" width="150"> <img src="app-test-2026-12/L-insp-de-3.jpg" width="150"></td>
<td><img src="app-test-2026-12/S2-submit-offline2.jpg" width="150"> <img src="app-test-2026-12/S5-edit-locked.jpg" width="150"></td>
</tr>
</table>

### Web and admin (`xportacar`)

| # | Sev | Where | Finding | Fix | Commit |
|---|-----|-------|---------|-----|--------|
| R-1 | Medium | Admin vehicle review | "Approve & List" said "now live" but, in fixed-price mode, published no listing: the car stayed invisible until someone also used "Publish listing" | both review actions publish the 7-day listing at the dialog's price, error if none | 1e12543 |
| R-2 | Medium | Admin and marketplace selects | Closed selects showed raw values: `pending_review`, the inspector's UUID, `ending_soon`, `en`, `buyer` | Base UI `Select` needs `items` → passed everywhere; status select gains Pending review / Changes requested | cef14cb |
| R-3 | Medium | Order (shared with B-33/B-34) | Port never stored; vehicle-page choice dropped | migration 043; choice carried in the order URL | f63f960 |
| R-4 | Low | KYC approved notification | "…you can now bid and use Buy Now" while bidding is off | fixed-price wording | 1d4b651 |
| R-5 | Medium | Home page (Chase's decisions, 14 Dec) | "Escrow-backed payment" (no escrow), "4 EU ports" (6), "200-point inspection" (the wizard has 30 photos + 5 documents, 10 paint panels and a damage map), English only | escrow and 200-point removed everywhere (incl. pre-launch page), ports counted from the code, all four languages | 1f52a85 |
| R-6 | Medium | In-app notifications | Stored in English for everyone | written in the recipient's language from the `notif.*` keys (`src/lib/notifications/copy.ts`); older English rows translated on display; `close-expired-auctions` redeployed | 5f9b9b0, 1104b81 |
| R-7 | — | Shared with the app | B-22 fee (9c55797), B-38 geocode (93aa6c6), B-41 visibility (6c2f53a, 044), B-48 specs (56504e1), B-49 (b2557e1), B-50 (22f52f1), B-51 (2693af1), B-53 freeze (e44187e) and the 36-hour banner after payment (2eb2dfe) | | |

<table>
<tr><th>R-5 home badges after (EN, DE)</th><th>R-6 notifications (German) · R-2 sort label</th><th>R-1 after</th></tr>
<tr>
<td><img src="app-test-2026-12/web-badges-en.jpg" width="220"><br><img src="app-test-2026-12/web-badges-de.jpg" width="220"></td>
<td><img src="app-test-2026-12/web-notifications-de.jpg" width="220"><br><img src="app-test-2026-12/web-marketplace-de.jpg" width="220"></td>
<td><img src="app-test-2026-12/web-admin-approve-list.jpg" width="220"></td>
</tr>
</table>

### Passes 5–7 (15 Dec)

Commits: web e0d8a54, 25b4127 · buyer 7180dce, fe78453 · inspector afe5ea5, abd2970.
All JS only (OTA). Every fix was checked on the emulator or the local web build.

| # | Sev | App | Where | Finding | Fix |
|---|-----|-----|-------|---------|-----|
| W-20 | Low | inspector (and buyer, web) | Upload and submit errors | Raw English "Network request failed" or database text inside translated alerts | `errorText()` in both apps: translated text only; offline: "No internet connection. The photo stays on your device and is uploaded when you submit." The web's order-save messages are translated too |
| P5-1 | Low | inspector | Sign-in, sign-up | E-mail placeholder was the real App Review login | `you@company.com`, as in the buyer app |
| P5-2 | High | inspector | Wizard, offline photo | A photo taken offline was dropped from the draft on leaving the wizard or when the app was killed, although the alert says it stays on the device | pending captures kept in the draft, file checked on resume, uploaded at Submit |
| P5-3 | Low | inspector | Wizard stepper (German, 5.5″) | "Überprüfung" broke mid-word | one line, shrinks to fit |
| P5-4 | Medium | inspector | Resuming an assigned inspection online | The saved vehicle row loaded after the draft and overwrote typed values (trim, mileage, colour, market spec, price) | draft applied after the vehicle loads; autosave waits for it |
| P5-5 | Low | inspector | Confirm dialogs | Cancel read "Cancel" in every language | translated |
| P5-6 | Low | inspector | Profile role badge | Raw "Inspector" in every language | translated (as B-29 in the buyer app) |
| P5-7 | Low | inspector | Change password | Fields not chained; Save under the keyboard | Next, Next, Go (as B-43) |
| P5-8 | High | buyer app + web | One order on two screens | A change saved on one screen (web or app) was not picked up by the other, which kept calling its old order "saved" with Confirm payment enabled, so payment could be declared, freezing the order, against an order or total not on screen. The first guard compared with the refreshed state, so a refresh behind the open payment sheet (the file picker puts the app in the background) slipped through | both screens follow a stored change when they show the stored order; declaring payment sends the order seen when the payment sheet opened (`orderKey`: method, port, TÜV, address, total) and is refused with "Your order was changed in the meantime…" before anything is uploaded |
| P5-9 | High | buyer app | Profile offline | A reload that failed (every visit) blanked the form and showed "KYC pending" for a verified buyer; saving that form online wiped name, company, country and phone | a failed reload keeps the screen; opened offline, Save loads the profile first and keeps what was typed; the KYC badge waits for a loaded profile |
| P5-10 | Medium | inspector | Profile | Same blank-form risk when opened offline; a failed save said "Couldn't change your password" | as P5-9; "Couldn't save / Your details could not be saved" |
| P5-11 | Low | buyer app | Payment proof sheet | The same file could be attached twice (the web skips it); a sixth file was dropped without a word | duplicates skipped; "Too many files" |
| P5-12 | Medium | inspector | Dashboard offline | Every refresh without a connection emptied the dashboard: assigned inspections vanished ("No vehicles assigned"), completed went to 0, the greeting fell back to the e-mail | last lists and name kept, with "No connection. This is the last list that loaded; pull down to refresh." |
| P5-13 | Medium | buyer app | Order and Purchases offline | A refresh without a connection lost the order's lock card (the 36-hour countdown came back) and emptied Purchases ("No purchases yet") | a failed refresh keeps the order; Purchases kept with "Couldn't refresh. Showing the last list loaded." |
| P6-1 | Medium | buyer app | Car page, Buy | The verification status was read once when the page opened: a buyer approved meanwhile kept getting "Verification required" until leaving the car | Buy reads it again; offline says "No connection" |
| P6-2 | Low | admin web | Invoice, list, Finance, Analytics | Every fixed-price sale called a "Winning hammer bid" / "Hammer" | neutral "Vehicle price" |
| P6-3 | Medium | admin web | Vehicle, Current status | The status box kept the page-load status after Mark as Picked Up / In Transit / Delivered (badge "In Transit", box "picked_up"); picked_up and in_transit missing from the box, list badges and the status type | the box follows the server status; both statuses added |
| P6-4 | Low | inspector | Profile opened offline | Stayed empty after the connection came back, until Save or a restart | reloads when shown again until loaded |

Checked and not a finding: the inspector's damage sheet saves on Android Back (by design:
the Back that hides the keyboard also reaches the sheet; Cancel discards); the
account-deletion sheet closes on Back (a dismiss); a stale web tab that tries to save after
payment was declared shows the translated lock message, then the locked view once its
reload lands (seen after 6 s on the local build); a mirrored layout after leaving Arabic
in Expo Go (store builds reload on a direction change; Expo Go can't). Harness lessons:
adb's injected SHIFT can lag after a focus change and swap the first two letters' case,
which explains a failed first sign-in in pass 5 (the typing helper now sends the first
character alone), and a PowerShell `| Select-Object -First 1` on a running test script
stops it after its first line (two admin "clicks" that did nothing).

<table>
<tr><th>P5-8 app (German)</th><th>P5-12 (German)</th><th>P5-11 (French)</th><th>Lock card, 6.7″ (Arabic)</th><th>P6-3 after</th></tr>
<tr>
<td><img src="app-test-2026-12/p5-order-changed-de.jpg" width="150"></td>
<td><img src="app-test-2026-12/p5-inspector-offline-note-de.jpg" width="150"></td>
<td><img src="app-test-2026-12/p5-too-many-files-fr.jpg" width="150"></td>
<td><img src="app-test-2026-12/p6-order-locked-ar-large.jpg" width="150"></td>
<td><img src="app-test-2026-12/p6-admin-status-box.png" width="190"></td>
</tr>
</table>

## Order freeze after payment (045, 2026-12-15)

**Decision (Chase, 15 Dec):** freeze the order once the buyer declares payment. After that,
the buyer can't change shipping, TÜV or port on the web, in the app or in the database.
Admins can still edit it.

**Before:** found in pass 2 (B-53). After "Confirm payment" with proof uploaded, the order
page still offered every option, and the server accepted the change until an admin
verified the payment. In the rehearsal's negative control, a declared order switched from
Rotterdam + TÜV (€59,520) to door-to-door Munich (€58,645).

**What "declared" means:** `invoices.payment_confirmed_at` is set. On the web and in the
app that happens when the buyer submits payment proof (`submitPaymentProofAction`,
`submit_payment_proof()`). `confirm_invoice_payment()` also sets it.

**Changes**
- **Database, migration 045** ([MIGRATIONS.md](../MIGRATIONS.md)):
  - `finalize_my_invoice()`, the buyer's only write path, refuses with `ORDER_LOCKED` once
    payment is declared on a confirmed order. Its body is otherwise byte-identical to 043.
  - Trigger `trg_invoices_order_freeze` keeps a frozen order's shipping method, port, price,
    distance, address, extras and amounts unchanged. Admins, the service role and direct
    database sessions are exempt. So the rule holds on the table itself, whatever path a
    later function or policy opens.
  - An order whose details were never confirmed when payment was declared can still be
    confirmed once; from then on it is frozen. Freezing an order with no shipping at all
    would leave it for an admin to repair.
- **Web** (e44187e, 2eb2dfe):
  - Once payment is declared, the order shows a lock notice (with the delivery address for
    door-to-door) instead of the selector, and has no "Update order details".
  - "Confirm payment" is enabled only while the order on screen is saved, with "Confirm
    your order details below first…". Otherwise unsaved changes would be frozen out.
  - The "saved" check now compares the port too: before, a port-only change read as saved
    and couldn't be saved at all.
  - `ORDER_LOCKED` is returned as a code and shown in the buyer's language.
  - The 36-hour "confirm your order" banner is hidden once payment is declared.
- **Buyer app** (4b0f25b):
  - The same lock card and gate.
  - If payment was declared elsewhere while the screen was open, "Confirm order" gets
    `ORDER_LOCKED`; the app shows "Order locked" and reloads the stored order.
  - A frozen order always shows what the database holds.
- **Passes 5–6 (P5-8, web e0d8a54, buyer 7180dce):** declaring payment, which freezes the
  order, now checks it is the order the buyer saw when the payment dialog or sheet
  opened, and refuses with "Your order was changed in the meantime…" when the other
  screen changed it. Both screens follow a stored change when they show the stored order.
  - Strings in EN/DE/FR/AR. JS only, OTA to 1.0.2, 1.0.1, 1.0.0.
- **Admins (046, evening of 15 Dec):** change a frozen order from the order page, re-priced
  by the database, with the current and new totals shown before saving
  ([below](#admin-change-order-migration-046)).

**Proof**
- **Rehearsal** (one rolled-back transaction, fixtures with explicit invoice numbers so
  the sequence is untouched): 28 checks before and after the migration, plus 8 metadata
  checks.
  - Before 045 (negative control): the buyer's switch to Genoa, to door-to-door, a change
    through a SECURITY DEFINER path and a second confirmation of a declared order all
    succeeded.
  - After 045: all four `ORDER_LOCKED`, row unchanged.
  - Unchanged by 045: edits before declaring, proof re-submission, admin, service-role and
    SQL-editor edits, payment verification and account-deletion anonymisation. Paid
    invoices still answer `INVOICE_NOT_PENDING`, anon still 42501, the function ACL and
    `search_path` are the same, md5 equals the file, `invoice_number_seq` unchanged.
  - Applied, then read back with the same 36 checks.
- **Live** (test buyer and test admin with real JWTs, one test car and invoice
  `ZZ-TEST-045-1`):

| # | Step | Result |
|---|------|--------|
| P1 | Buyer confirms the order (Hamburg) before declaring | ok, €58,008 |
| P2 | Buyer changes it before declaring (Rotterdam + TÜV) | ok, €61,578 |
| — | Web (local build): Genoa clicked → "Update order details" enabled and "Confirm payment" disabled with the hint; saved → Genoa stored | ok |
| P3 | Buyer declares payment | `payment_confirmed_at` set |
| P4 | Buyer RPC: Bremerhaven, no TÜV | `ORDER_LOCKED`, row unchanged |
| P5 | Buyer RPC: door-to-door Munich | `ORDER_LOCKED`, row unchanged |
| P6 | Buyer PATCHes the invoice row directly | 0 rows |
| P7 | App path `POST /api/invoice/:id/finalize` (local build) | HTTP 400 `code: ORDER_LOCKED`, translated message |
| P8 | Admin PATCH (Genoa, TÜV removed, total re-set) | 1 row, €58,008 |
| P9 | Same as P7 against production after the deploy | HTTP 400 `code: ORDER_LOCKED` |

- **On screen:**
  - Web: the gate in English and the frozen order in German on the local build; French
    on production after the deploy.
  - App (5.5″ emulator, production database): "Confirm payment" disabled with the hint
    after an unsaved TÜV tick. Payment was then declared from outside the app, and
    "Confirm order" answered "Order locked". The screen then showed the lock card and the
    stored order (Genoa, no TÜV, €58,008), discarding the unsaved tick.

<table>
<tr><th>Web: gate (EN, unsaved port change)</th><th>Web: frozen (DE)</th><th>App: gate · alert · frozen</th></tr>
<tr>
<td><img src="app-test-2026-12/freeze-web-gate-en.jpg" width="230"></td>
<td><img src="app-test-2026-12/freeze-web-frozen-de.jpg" width="230"></td>
<td><img src="app-test-2026-12/freeze-app-gate.jpg" width="110"> <img src="app-test-2026-12/freeze-app-locked-alert.jpg" width="110"><br><img src="app-test-2026-12/freeze-app-frozen-top.jpg" width="110"> <img src="app-test-2026-12/freeze-app-frozen-invoice.jpg" width="110"></td>
</tr>
</table>

## Follow-up 15 Dec (evening): admin order change and the open items

**Brief (Chase, "XportACar — last items"):** an admin button to change a locked order
(shipping, port, delivery address, TÜV), re-priced, with the old and new totals shown before
saving, admin only, proven on production with a test order; fix every open item that needs
no decision and check each on screen; ship (web push, OTAs to 1.0.2, 1.0.1 and 1.0.0, a secret
scan before every push); move the report generator into `docs/reports/`; update the two PDFs;
docs. One Claude session plus one reviewer subagent ([review](#review-of-the-follow-up)).

### Admin "Change order" (migration 046)

- **Database** ([MIGRATIONS.md](../MIGRATIONS.md)):
  - `price_order()` holds the pricing `finalize_my_invoice()` had inline, moved verbatim
    (compared mechanically with 045): shipping by method, port and address, TÜV, the 2.9% fee
    and the total. Internal: no API role can execute it.
  - `finalize_my_invoice()`: the same checks, UPDATE and result, priced by `price_order()`.
  - `admin_change_order()`: admins only, pending invoices only (a verified payment keeps its
    amounts). `p_save = false` returns the stored order, the new one (each with its totals)
    and a key of both; `p_save = true` writes only while the key and the new total still
    match, else `ORDER_CHANGED`, and adds an `admin_audit_log` row `change_order`.
- **Admin order page** (`/admin/invoices/[id]`): once the buyer has declared payment, an
  "Order locked for the buyer" section with **Change order**: a RoRo port or door-to-door
  (the buyers' address autofill), TÜV, then **Review change** (current and new delivery,
  shipping, TÜV, fee and total, and the difference) and **Save change**, which saves only the
  reviewed selection. Strings in EN/DE/FR/AR (`admin.changeOrder`). "Verify payment received"
  now carries the total on screen, so a change made meanwhile is not verified unseen.
- **Rehearsal** (rolled back, cluster 7634664568297872568):
  - 50 parity cases (every port and spelling, door-to-door in all table cities and local
    spellings, geocoded and out-of-range coordinates, odd extras, fee rounding): the old and
    the new `finalize_my_invoice()` returned the same JSON and stored the same row, 50/50.
  - Admin battery: buyer, inspector, anon and service role refused (42501); a preview writes
    nothing; a wrong or missing key or another total → `ORDER_CHANGED`; a save writes and logs;
    the buyer still gets `ORDER_LOCKED`; a paid invoice → `INVOICE_NOT_PENDING`.
  - Applied, then read back with the same checks: identical.
  - After the review the key covers the new order too. Second rehearsal with a negative
    control: with the first version a port switched off between review and save was saved
    as Hamburg, and another selection could be saved with a preview's key; with the second,
    both `ORDER_CHANGED`. Re-applied, read back. Live md5: `price_order` `70ea83ca…`,
    `finalize_my_invoice` `1746a13e…`, `admin_change_order` `70db98dd…` (all equal the file).
- **Live** (test buyer, admin and inspector on `@resend.dev` sinks, ten test listings, a car
  bought in the app; invoice XPC-2026-000001, numbering reset afterwards):

| # | Step | Result |
|---|------|--------|
| L1 | Buyer buys in the app with Genoa + TÜV, reopens it, picks Rotterdam, confirms through the app's endpoint on the local build | €64,253.40; local server log "NOT sent … no mail transport" |
| L2 | Buyer declares payment as the app does (receipt in `payment-proofs`, `submit_payment_proof()`) | `payment_confirmed_at` set: locked |
| L3 | Admin on the local build: door-to-door Munich without TÜV, then Genoa + TÜV | reviewed and saved both ways; €63,378.40, €64,253.40 |
| P1 | Buyer: RPC `finalize_my_invoice` (door-to-door Berlin) | `ORDER_LOCKED` |
| P2 | Buyer: the app endpoint on www.xportacar.com (Bremerhaven, no TÜV) | HTTP 400 `ORDER_LOCKED` |
| P3 | Buyer PATCHes the row | 0 rows |
| P4 | Buyer calls `admin_change_order` and `price_order` | 42501, 42501; order unchanged |
| P5 | Admin on www.xportacar.com: Change order → door-to-door, Leopoldstr. 1, 80802 Munich, TÜV off → Review | current €64,253.40, new €63,378.40, difference −€875.00 |
| P6 | Save | "Order changed. The invoice total is now €63,378.40."; row door_to_door, 770 km, €7,195, no TÜV, fee €1,583.40, €63,378.40, payment still declared; audit row by the test admin |
| P7 | Expected totals from `src/lib/distance.ts` | €64,253.40 before, €63,378.40 after: equal |
| P8 | Invoice PDF from production | "Door-to-Door Delivery (770 km) EUR 7,195.00", "TOTAL DUE EUR 63,378.40", no TÜV line |
| P9 | Buyer's order page on production | lock card with Leopoldstr. 1, 80802 Munich; "Door-to-door delivery (770 km)"; €63,378 |
| P10 | Buyer opens `/admin/invoices/:id` | sent to `/` |
| P11 | Admin changes it back (Genoa + TÜV) | saved; the page's invoice follows by itself 7.5 s after Save (the save round trip takes ~4.3 s on Vercel, "Saving…" meanwhile) |

### The seven open items

| # | What it was | Cause and fix | Checked on screen |
|---|-------------|---------------|-------------------|
| O-1 | Buyer: taps on cars and filter chips in the marketplace ignored after coming back to the app, until a restart | **Root cause found.** A Back or Home gesture made while the list is still gliding starts as a touch on the list; the ScrollView takes it (it is gliding) and cancels its pending "momentum end"; Android then takes the gesture over and sends a cancel instead of a lift, so no end ever comes. React Native's ScrollView then treats every later touch as "stop the scroll" (`_isAnimating`) and keeps it from the cards until the next drag. (`disableScrollViewPanResponder`, the earlier candidate, would not help: that check runs first.) `src/lib/scrollTapGuard.ts` records the missing end once the list has been still for 300 ms, and when the app comes back; on the marketplace, watchlist, purchases and the filter chip row (buyer 6ff12c9) | 5.5″, touches injected with `adb input motionevent`: a fling, a touch during the glide, a cancel; and a fling, the Back gesture during the glide, back to the app. Guard in dry run: begin without end, both later taps ignored. Guard on: "momentum end never came: list released", the first tap opens the car |
| B-12 | Buyer, 5.5″: the change-password and delete-account sheets slid up with the keyboard (top off screen, delete button under the keyboard) | The sheets sit in a ScrollView inside the modal: centred while they fit, scrollable once the keyboard leaves less room (buyer 6ff12c9) | 5.5″, both sheets with the keyboard open: the focused field above the keyboard, Save and "Delete my account" reachable by scrolling |
| W-7 | Inspector: camera refused, no shortcut to Settings | "Camera disabled" now has **Open Settings** (`Linking.openSettings`); the sign-up ID photo, a photo-library permission, said "Camera disabled" too and now says "Photo access off" with the same button (inspector f78e922) | Expo Go's camera refused for good (`pm set-permission-flags … user-fixed`): the alert, then Android's App info page for the app |
| — | Buyer: an unconfirmed order reopened from Purchases started at Hamburg without TÜV | App: `src/lib/orderChoice.ts` remembers the choice per listing (the car page at purchase, the order screen while unconfirmed) in memory and SecureStore. Web: the order page uses the choice remembered in the tab when opened from the dashboard, an e-mail or a notification. A confirmed order always shows the database's (web 83631db, buyer 6ff12c9) | App: bought with Genoa + TÜV, reopened from Purchases: Genoa + TÜV, also after a cold restart; Rotterdam picked on the order screen survives reopening. Web (local build): Rotterdam + TÜV picked, dashboard and back: kept, nothing stored |
| — | Web: `finalize.ts` logged "sent" with no mail transport | `sendInvoiceEmail()` returns the transport's result; the log says "sent", or "NOT sent" and why (web 83631db) | The app's confirm on the local build without `RESEND_API_KEY`: "… NOT sent to …: no mail transport (RESEND_API_KEY is not set)" |
| — | Buyer: a long e-mail address wrapped the bank-details line's final "." onto its own line | "Bank details will be sent to your registered email:", the address on its own line, no full stop (`won.bankDetailsTo`, four languages; buyer 6ff12c9) | 5.5″ with a 63-character test address: two lines, no lone "." |
| — | Admin: no form to change a frozen order | Migration 046 and Change order ([above](#admin-change-order-migration-046)) | production, P1–P11 |

<table>
<tr><th>O-1 before (guard in dry run)</th><th>O-1 after</th><th>B-12 password</th><th>B-12 delete</th><th>W-7 alert</th><th>W-7 Settings</th></tr>
<tr>
<td><img src="app-test-2026-12/p8-o1-before.jpg" width="120"></td>
<td><img src="app-test-2026-12/p8-o1-after.jpg" width="120"></td>
<td><img src="app-test-2026-12/p8-b12-password-keyboard.jpg" width="120"></td>
<td><img src="app-test-2026-12/p8-b12-delete-keyboard.jpg" width="120"></td>
<td><img src="app-test-2026-12/p8-w7-camera-alert.jpg" width="120"></td>
<td><img src="app-test-2026-12/p8-w7-settings.jpg" width="120"></td>
</tr>
<tr><th>Reopened order</th><th>Bank e-mail (pixelated)</th><th colspan="4">Admin: Change order, production</th></tr>
<tr>
<td><img src="app-test-2026-12/p8-reopened-order.jpg" width="120"></td>
<td><img src="app-test-2026-12/p8-bank-email.jpg" width="120"></td>
<td colspan="4"><img src="app-test-2026-12/p8-admin-change-review.png" width="360"></td>
</tr>
</table>

### Review of the follow-up

Per Chase's review rule: stated before launch, **1 reviewer, ~150k tokens**, the uncommitted
diff of the three repos only. It used **201,831 tokens** by the harness count (its own
estimate: 125k). No security hole and no money bug. Acted on:
- **Medium:** the app's cold-start fallback could store Hamburg over a remembered choice
  (`loadInvoice()` marked every row as restored): it now returns the row and the fallback
  checks `shipping_method`.
- **Low:** the save key now covers the new order too (046 re-applied, negative control above);
  "Verify payment received" pins the total; on a reload the web order page prefers the tab's
  remembered choice over the URL's; SecureStore entries compact (8 orders, ~70 bytes each,
  under the 2 KB value limit); the filter chip row guarded as well.
- Its first finding, `app.json` `webUrl` pointing at the local web, was the test setting; it
  was restored before every commit and OTA (the OTA script refuses a changed `app.json`).

## OTA updates

Each was published with `expo.version` set to the runtime (policy `appVersion`), the
`Runtime version` line was checked, and `app.json` was restored from git. Cross-checked
with `eas update:list --branch production` on 2026-12-15.

| When (+04) | App | Release | 1.0.2 | 1.0.1 | 1.0.0 |
|------------|-----|---------|-------|-------|-------|
| 14 Dec 22:24 | buyer | App test (all buyer fixes up to f816714) | `457caf66-f57a-4c09-bc94-58c4798b716e` | `1bbbfd22-2586-4d79-ae5f-38d546302eaa` | `c1816cae-7638-4019-a4fa-f061e8fa172b` |
| 14 Dec 22:28 | inspector | App test, release 1 (up to ef2eeb6) | `4a7635d8-3436-4358-852a-c357b94cbc00` | `4589d26f-b6bd-4eb2-b98e-6a154f2a463f` | `4cda4a87-f842-4d71-993a-e3a4008bac68` |
| 14 Dec 22:40 | inspector | Release 2, replaces 1 (95cd52a, 3a06255). Release 1 carried W-17's public-bucket retry for under an hour; the sweep found only the test car's file | `eb35c37d-6726-4827-ad72-620a413e47bc` | `4ef9b4d0-73cd-4d30-a98a-e358d2feee0f` | `67be0b57-b140-4274-afbc-ea5870271f6e` |
| 15 Dec 10:53 | buyer | Order freeze (4b0f25b) | `43a6c945-feac-4201-a210-663c7bedc77b` | `fbad99dc-6406-4f42-975e-332676dfe47d` | `0778a890-5d2b-4930-a804-25384720c4fc` |
| 15 Dec ~17:50 | buyer | Passes 5–7 (7180dce, fe78453) | `19dbf9b1-9c0e-468f-b58d-c4f62f2b9833` | `596659bd-c824-4629-8c65-a119dd0ef6e4` | `6124eb65-5f72-4a5f-bce7-0a62b3c8d8c4` |
| 15 Dec ~18:00 | inspector | Passes 5–7 (afe5ea5, abd2970) | `5e202c26-127e-4fb9-81f2-0865141b69f7` | `1181418c-1a74-4836-988f-2c9719a9b40e` | `3a0e6a05-5f8e-4473-9b9a-cdf0675a93d2` |
| 15 Dec ~20:25 | buyer | Open items: O-1, B-12, reopened order, long e-mail (6ff12c9) | `413ab358-118c-422f-9eea-65f74cb7883e` | `6e8f164a-6d9a-4753-bb7a-414056d57b97` | `8aaf854d-7f4c-4d35-bfe5-c797f14f3429` |
| 15 Dec ~20:30 | inspector | W-7, Open Settings (f78e922) | `26ee923f-5842-46b6-aedd-8381b201a1fd` | `872c30fc-16a9-4c35-bae9-77478ef1aa9f` | `be480cc2-0fa6-4a8b-8d09-c8a9e04cd329` |

The audit's own OTAs (13 Dec) are in [AUDIT_2026-12.md](AUDIT_2026-12.md).

## Migrations

All rehearsed in a rolled-back transaction (with a negative control), applied, and read
back on cluster 7634664568297872568. Check grids are in [MIGRATIONS.md](../MIGRATIONS.md).

| # | File | Purpose |
|---|------|---------|
| 041 | `041_kyc_retention.sql` | KYC kept 5 years after deletion, admin-only, purged daily (A-4) |
| 042 | `042_vehicle_documents_bucket.sql` | Private `vehicle-documents` bucket for seller documents (A-7) |
| 043 | `043_invoice_shipping_port.sql` | Orders record the RoRo port (B-34) |
| 044 | `044_vehicle_visibility_in_transit.sql` | Buyers keep seeing their car while picked up / in transit (B-41) |
| 045 | `045_order_freeze_after_payment.sql` | Order frozen once payment is declared (B-53) |
| 046 | `046_admin_change_order.sql` | Admins change a locked order from the order page, re-priced by the database (open item) |

## Needs a real iPhone

Testing was on Android in Expo Go, so these are unverified:

- Arabic RTL mirroring of layouts (text renders correctly).
- Push notifications (off until a native build).
- iOS keyboard handling (the Android path of `KeyboardAwareScroll` changed; iOS is
  unchanged).
- Safe areas around the notch and Dynamic Island.
- The iOS photo picker and HEIC conversion.
- The share sheet with the invoice PDF.
- SecureStore chunking in the iOS keychain.
- Each OTA bundle was export-checked, not run in a store binary.

## Open items

None from testing. The seven items left after pass 7 were all fixed on the evening of
15 Dec and checked on screen ([details](#the-seven-open-items)):

| # | App | What | Status |
|---|-----|------|--------|
| O-1 | buyer | Taps in the marketplace ignored after returning to the app, until a restart (13 Dec, also behind the filter-chip report B-17) | Fixed: root cause found and reproduced (a Back/Home gesture during a fling leaves the ScrollView "still scrolling"); `scrollTapGuard` |
| B-12 | buyer | Change-password and delete-account sheets pan with the keyboard on the 5.5″ phone | Fixed: the sheets scroll |
| W-7 | inspector | Camera permission denied: no shortcut to Settings | Fixed: "Open Settings" |
| — | buyer | Reopening an unconfirmed order from Purchases starts at Hamburg / no TÜV | Fixed: app and web remember the choice |
| — | web | `finalize.ts` logs "sent" even when no mail transport is configured | Fixed: logs the real result |
| — | buyer | A long e-mail address wraps the bank-details line's final "." onto its own line | Fixed: the address on its own line |
| — | admin web | No admin form to change a frozen order | Built: migration 046 and "Change order" |

Still to do, outside testing: the [real iPhone checks](#needs-a-real-iphone), and Simon's
answer on the home page's "OEM service history check" claim (already on the page, outside
Chase's 14 Dec decision on the home page claims; asked in the report for Simon).

## Test data and cleanup

- **14 Dec** (end of testing):
  - Deleted: 26 test cars with their listings, photos, damages, paint readings and status
    events; 4 invoices (XPC-2026-000001…000004); 148 Storage files; 3 test accounts.
  - Also deleted: b1's retained KYC record and its 2 files, and 23 test notifications.
    Some of those had gone to the real admin accounts, in-app only.
  - The 15 original accounts were not touched. `invoice_number_seq` was reset to (1, false).
- **15 Dec** (order-freeze proof): 2 test accounts (`@resend.dev` sink addresses), 1 car, 1
  listing and 1 invoice (explicit number `ZZ-TEST-045-1`, so the sequence wasn't used) were
  deleted. Read back afterwards:
  - 0 vehicles, listings and invoices; no test rows in any table (notifications, e-mail
    log, audit log, watchlist, quotes, push tokens).
  - No Storage objects since 13 Dec outside the recovery bucket; 15 accounts, none created
    since 13 Dec.
  - `invoice_number_seq` (1, false), confirmed with a guarded `setval`: the next invoice is
    **XPC-2026-000001**.
- **15 Dec** (passes 5–7), one rehearsed transaction (fingerprint check, exactly 3 test
  logins, no car older than the test day) plus the Storage and Admin APIs:
  - Deleted: 11 cars (3 inspected in the apps, 8 seeded) with their listings, photos,
    damages, paint readings and status events; 7 invoices (XPC-2026-000001…000007); 163
    Storage files (photos, seller documents, payment proofs, KYC files, an inspector ID
    photo); 3 test logins (2 more had deleted themselves in the app).
  - Also deleted: 55 test notifications (40 had gone to the four real admin accounts, in
    app only), 14 admin-audit rows, the 2 `kyc_retained` records from the in-app
    deletions, 1 inspector application, 4 KYC submissions, 2 e-mail-log rows.
  - Read back: 0 vehicles, listings, invoices, photos, damages, paint readings and events;
    notifications 13, `kyc_retained` 2 and KYC submissions 2, as before; no Storage object
    and no notification or audit row from 15 Dec; the 15 original logins exactly (14
    profiles: one login from 7 May 2026 has none, unchanged); `invoice_number_seq` (1,
    false), so the next invoice is **XPC-2026-000001**.
  - Both emulators wiped of test files (Downloads, Pictures, temporary screenshots) and
    Expo Go's data; Expo Go's per-app language reset.
- **15 Dec, evening** (follow-up): baseline read first, then the Admin and Storage APIs:
  - Deleted: 3 test logins (buyer, admin, inspector on `@resend.dev` sinks), 10 test cars
    and their listings, the purchase's bid row, invoice XPC-2026-000001, its payment proof
    file, 5 notifications ("payment proof submitted": 4 had gone to the four real admin
    accounts, in app only, 1 to the test admin) and the 4 `change_order` audit rows. No
    e-mail was sent (e-mail log 0 before and after): the order was confirmed on the local
    build, and the production steps were refusals and the admin change, which sends none.
  - `invoice_number_seq` reset with the guarded `setval` (no invoice exists): (1, false),
    next invoice **XPC-2026-000001**.
  - Read back against the baseline, every count equal: the 15 original logins exactly (all
    present, none other; newest account 7 Oct), 14 profiles, 0 vehicles, listings and
    invoices, notifications 13, audit rows 6, Storage objects 41, KYC 2 + 2, e-mail log 0;
    landing mode still on, market prices and bidding off.
  - Emulator: Expo Go's data cleared (the deleted test sessions, the remembered order
    choices), the camera permission restored, the helper scripts removed.
- **Kept on purpose:**
  - The `recovery-20261213` bucket (35 files) and the `recovery_20261213_*` tables, the
    audit's backups (A-1, maintenance §5).
  - The 2 `kyc_retained` rows: 041's registration of accounts deleted before the audit.
    Neither is test data.
- **Screenshots:** 938 were taken. The 56 in `app-test-2026-12/` were each checked by eye
  for passwords, login e-mails, Simon's or Martin's details, IBANs and invoice data.
  - Test login e-mails (4 screenshots) and test invoice numbers (2 web crops) are
    pixelated.
  - No invoice PDF or bank-details screen is included.
  - The personas (Lena Hoffmann, Jonas Weber, Omar Haddad, QA Admin, ZZ Test 045) are
    fictional, and all amounts are test purchases.
  - Passes 5–7 took about 400 more. Five were added (`p5-*`, `p6-*`), each checked by eye:
    no e-mail address, password, bank detail or invoice number. Every other screenshot
    outside the repo, in both working folders and on both emulators, is deleted. The
    personas of passes 5–7 (Lena Fischer, Julien Moreau, Sofia Romano, Karim Nasser) are
    fictional too.
  - The evening follow-up added nine (`p8-*`), each checked by eye: no password, bank
    detail or invoice number; `p8-bank-email` shows the payment-instructions box (no bank
    details are on that screen) with the test address pixelated. Its persona (Lea Brandt)
    is fictional; the screenshots that showed the test password were deleted.
