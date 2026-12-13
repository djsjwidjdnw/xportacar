// notify-watchlist-matches — cron Edge Function (every 30 min). Finds listings
// that went live in the last ~35 min (an active auctions row whose start_time is
// in the window — a publish, a relist, or an auction starting) and emails users
// whose SAVED SEARCH matches, max 1 watchlist email per user per day.
//
// It used to scan vehicles with status 'listed' updated in the window. In the
// fixed-price marketplace a published car is 'in_auction' and 'listed' means the
// 7-day listing EXPIRED (close-expired-auctions puts it back), so new listings
// never matched and every expiry would have emailed a car that is no longer for
// sale.
//
// Matching (conservative, anti-spam): a saved_searches.filters row matches a
// vehicle if its `make` equals the vehicle make (case-insensitive) OR its `q`
// free-text appears in "{year} {make} {model}". Searches with neither are
// skipped (too broad). The actual email is sent (branded + localized) by the
// web app's /api/internal/notify route — we just decide who + dedup.
//
// Deploy:  supabase functions deploy notify-watchlist-matches --no-verify-jwt
// Secrets: supabase secrets set CRON_SECRET=<secret>  SITE_URL=https://xportacar.com
// Schedule: see the pg_cron SQL in the batch notes (every 30 min).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async (req) => {
  const secret = Deno.env.get("CRON_SECRET") ?? "";
  if (!secret || req.headers.get("x-cron-secret") !== secret) {
    return json({ error: "unauthorized" }, 401);
  }
  const SITE = (Deno.env.get("SITE_URL") ?? "https://xportacar.com").replace(/\/$/, "");
  const admin = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  );

  const nowIso = new Date().toISOString();
  const sinceIso = new Date(Date.now() - 35 * 60 * 1000).toISOString();

  // Listings that went live in the window and are still live.
  const { data: listings, error } = await admin
    .from("auctions")
    .select("id, start_time, end_time, buy_now_price_eur, starting_price_eur, vehicle:vehicles!vehicle_id ( id, make, model, year )")
    .eq("status", "active")
    .gte("start_time", sinceIso)
    .lte("start_time", nowIso)
    .gt("end_time", nowIso);
  if (error) return json({ error: error.message }, 500);
  const vehicles = ((listings ?? []) as ListingRow[])
    .map((l) => {
      const v = Array.isArray(l.vehicle) ? l.vehicle[0] : l.vehicle;
      return v ? { ...v, price: l.buy_now_price_eur ?? l.starting_price_eur ?? null } : null;
    })
    .filter((v): v is NewListing => v !== null);
  if (vehicles.length === 0) return json({ ok: true, vehicles: 0, sent: 0 });

  // All saved searches + their owners' email/language.
  const { data: searches } = await admin
    .from("saved_searches")
    .select("user_id, filters, profiles:profiles!user_id ( email, language )");

  const dayAgoIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  let sent = 0;
  const emailedThisRun = new Set<string>();

  for (const v of vehicles) {
    const title = `${v.year} ${v.make} ${v.model}`;
    for (const s of (searches ?? []) as SavedSearch[]) {
      const f = (s.filters ?? {}) as Record<string, string>;
      const makeMatch = f.make && String(f.make).toLowerCase() === String(v.make).toLowerCase();
      const qMatch = f.q && title.toLowerCase().includes(String(f.q).toLowerCase());
      if (!makeMatch && !qMatch) continue;

      const prof = Array.isArray(s.profiles) ? s.profiles[0] : s.profiles;
      const to = prof?.email;
      if (!to || emailedThisRun.has(s.user_id)) continue;

      // Rate limit: max 1 watchlist email per user per day.
      const { data: recent } = await admin
        .from("automated_email_log")
        .select("id")
        .eq("user_id", s.user_id)
        .eq("kind", "watchlist_match")
        .gte("sent_at", dayAgoIso)
        .limit(1);
      if (recent && recent.length > 0) { emailedThisRun.add(s.user_id); continue; }

      const price = v.price;
      const ok = await postEmail(SITE, secret, {
        kind: "watchlist_match", to, locale: prof?.language ?? undefined,
        vehicleTitle: title, vehicleId: v.id, priceEur: price ?? undefined,
      });
      if (ok) {
        await admin.from("automated_email_log").insert({ user_id: s.user_id, kind: "watchlist_match", ref_id: v.id });
        emailedThisRun.add(s.user_id);
        sent++;
      }
    }
  }

  console.log(`notify-watchlist-matches: vehicles=${vehicles.length} sent=${sent}`);
  return json({ ok: true, vehicles: vehicles.length, sent });
});

interface ListingRow {
  id: string;
  start_time: string;
  end_time: string;
  buy_now_price_eur: number | null;
  starting_price_eur: number | null;
  vehicle: { id: string; make: string; model: string; year: number } | { id: string; make: string; model: string; year: number }[] | null;
}
interface NewListing { id: string; make: string; model: string; year: number; price: number | null }

interface SavedSearch {
  user_id: string;
  filters: Record<string, string> | null;
  profiles: { email?: string | null; language?: string | null } | { email?: string | null; language?: string | null }[] | null;
}

async function postEmail(site: string, secret: string, payload: Record<string, unknown>): Promise<boolean> {
  try {
    const res = await fetch(`${site}/api/internal/notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-cron-secret": secret },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch (e) {
    console.error("notify-watchlist-matches: post failed", (e as Error)?.message);
    return false;
  }
}

function json(b: unknown, status = 200) {
  return new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
}
