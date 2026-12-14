import "server-only";

// Auction settlement.
//
// The close-expired-auctions cron (every 2 min) is the main writer; these
// helpers settle a just-expired auction lazily — whenever a page that cares about the
// outcome (watchlist, dashboard) is viewed, it asks us to settle the auctions
// it just read.  Everything is best-effort and idempotent: settlement only
// touches rows that are still 'active' with a past end_time, so re-running is
// a no-op.  Uses the service-role client because RLS only lets staff write
// auctions.

import { createAdminClient } from "@/lib/supabase/admin";
import { sendAuctionWonEmail } from "@/lib/email";
import { getAppSettings } from "@/lib/settings";
import { localizedNotification } from "@/lib/notifications/copy";

interface DueAuction {
  id: string;
  vehicle_id: string;
  current_bid_eur: number | null;
  reserve_price_eur: number | null;
}

/**
 * Settle the given auctions if their end_time has passed but status is still
 * 'active'.  Winner = highest bidder when the reserve (if any) is met.
 */
export async function settleEndedAuctions(auctionIds: string[]): Promise<void> {
  const ids = Array.from(new Set(auctionIds.filter(Boolean)));
  if (ids.length === 0) return;

  try {
    const admin = createAdminClient();
    // Runs inside after() callbacks, where request cookies are unavailable, so
    // read the flag with the service-role client. With bidding off, an expired
    // listing is never awarded to a bidder — a sale only happens via buy_now().
    const { biddingEnabled } = await getAppSettings(admin);
    const { data: due } = await admin
      .from("auctions")
      .select("id, vehicle_id, current_bid_eur, reserve_price_eur")
      .in("id", ids)
      .eq("status", "active")
      .lte("end_time", new Date().toISOString());

    for (const a of (due ?? []) as DueAuction[]) {
      const { data: top } = await admin
        .from("bids")
        .select("bidder_id, amount_eur")
        .eq("auction_id", a.id)
        .order("amount_eur", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      const reserve = a.reserve_price_eur == null ? null : Number(a.reserve_price_eur);
      const finalBid =
        top?.amount_eur != null ? Number(top.amount_eur)
        : a.current_bid_eur != null ? Number(a.current_bid_eur)
        : null;
      const reserveMet = reserve == null || (finalBid != null && finalBid >= reserve);
      const winnerId = biddingEnabled && top?.bidder_id && reserveMet ? (top.bidder_id as string) : null;

      // The `.eq("status","active")` guard makes this safe against a double
      // settle from two concurrent page loads — only the first wins.
      const { error: updErr } = await admin
        .from("auctions")
        .update({
          status: winnerId ? "sold" : "ended",
          winner_id: winnerId,
          ...(finalBid != null ? { current_bid_eur: finalBid } : {}),
        })
        .eq("id", a.id)
        .eq("status", "active");
      if (updErr) continue;

      // Unsold (always, in the fixed-price marketplace): put the vehicle back
      // to 'listed' — the same outcome as the close-expired-auctions sweep — so
      // the admin can relist it. The in_auction guard never touches a vehicle
      // that buy_now() just sold.
      if (!winnerId) {
        await admin.from("vehicles").update({ status: "listed" }).eq("id", a.vehicle_id).eq("status", "in_auction");
      }

      if (winnerId) {
        await admin.from("vehicles").update({ status: "sold", sold_at: new Date().toISOString() }).eq("id", a.vehicle_id);
        const won = await localizedNotification(admin, winnerId, "auctionWon");
        await admin.from("notifications").insert({
          user_id: winnerId,
          type: "auction_won",
          title: won.title,
          body: won.body,
          data: { auction_id: a.id, amount_eur: finalBid },
        });
        // Localized "you won" email (best-effort) — mirrors the Buy Now path so
        // timer-settled winners are also emailed, not just notified in-app.
        const { data: winner } = await admin
          .from("profiles").select("email, full_name, language").eq("id", winnerId).single();
        const w = winner as { email?: string; full_name?: string; language?: string } | null;
        if (w?.email) {
          await sendAuctionWonEmail({
            to: w.email, name: w.full_name ?? "", auctionId: a.id,
            amountEur: Number(finalBid ?? 0), locale: w.language ?? undefined,
          });
        }
      }
    }
  } catch {
    // Best-effort — settlement must never break the page that triggered it.
  }
}

/**
 * Remove the given vehicles from a user's watchlist.  Used to drop vehicles
 * whose auction has ended (won items live on in the dashboard's Won Auctions;
 * lost / un-bid items simply disappear).  Scoped to the user + vehicle ids.
 */
export async function pruneWatchlistVehicles(userId: string, vehicleIds: string[]): Promise<void> {
  const ids = Array.from(new Set(vehicleIds.filter(Boolean)));
  if (!userId || ids.length === 0) return;
  try {
    const admin = createAdminClient();
    await admin
      .from("watchlist")
      .delete()
      .eq("user_id", userId)
      .in("vehicle_id", ids);
  } catch {
    // Best-effort.
  }
}
