import { after } from "next/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, ArrowRight, Trophy } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { PayNowButton } from "@/components/buyer/PayNowButton";
import { WonInvoice, type StoredOrder } from "@/components/buyer/WonInvoice";
import { signedInvoicePdfUrl } from "@/lib/invoice/signedUrl";
import { orderKey } from "@/lib/invoice/orderKey";
import {
  StatusTimeline,
  TIMELINE_STEPS,
  type StatusEvent,
  type TimelineStatus,
} from "@/components/buyer/StatusTimeline";
import { createClient } from "@/lib/supabase/server";
import { settleEndedAuctions } from "@/lib/auctions";
import { getAppSettings } from "@/lib/settings";
import { LISTING_UNAVAILABLE_URL, isMissingRow } from "@/lib/listing-redirect";
import { isStripeConfigured } from "@/lib/stripe";
import { getTranslations, resolveLocale } from "@/i18n/server";
import { auctionPhase, cn } from "@/lib/utils";
import type { ShippingChoice } from "@/components/vehicle/ShippingOptions";

interface InvoiceRow {
  id: string;
  status: string;
  invoice_number: string | null;
  created_at: string;
  payment_confirmed_at: string | null;
  amount_eur: number | string;
  platform_fee_eur: number | string;
  total_eur: number | string;
  shipping_method: string | null;
  shipping_port: string | null;
  shipping_eur: number | string | null;
  shipping_distance_km: number | null;
  extras: { name: string; price_eur: number }[] | null;
  shipping_line1: string | null;
  shipping_line2: string | null;
  shipping_city: string | null;
  shipping_postal_code: string | null;
  shipping_country: string | null;
  shipping_latitude: number | string | null;
  shipping_longitude: number | string | null;
}

export async function generateMetadata() {
  const t = await getTranslations("purchase");
  return { title: t("metaTitle") };
}

type WonAuctionRow = {
  id: string; status: "scheduled" | "active" | "ended" | "sold" | "cancelled"; winner_id: string | null;
  start_time: string; end_time: string; current_bid_eur: number | null; buy_now_price_eur: number | null;
  vehicle: { id: string; year: number; make: string; model: string; trim: string | null; vin: string; status: string; sold_at: string | null; location_city: string; location_country: string } | null;
};

export default async function AuctionWonPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ship?: string; port?: string; tuv?: string }>;
}) {
  const { id } = await params;
  // The choice made on the vehicle page (BuyPanel appends it): the order's
  // starting point until the buyer confirms one.
  const sp = await searchParams;
  const initialChoice: ShippingChoice | null = sp.ship === "door"
    ? { method: { kind: "door" }, tuv: sp.tuv === "1" }
    : sp.ship === "port"
      ? { method: { kind: "port", port: (sp.port ?? "Hamburg").slice(0, 40) }, tuv: sp.tuv === "1" }
      : null;
  const supabase = await createClient();
  const t = await getTranslations("timeline");
  const tp = await getTranslations("purchase");
  const locale = await resolveLocale();

  const [{ data: { user } }, { biddingEnabled }] = await Promise.all([
    supabase.auth.getUser(),
    getAppSettings(),
  ]);
  if (!user) redirect(`/login?next=/auction/${id}/won`);

  const { data: auctionRow, error } = await supabase
    .from("auctions")
    .select(`
      id, status, winner_id, start_time, end_time, current_bid_eur, buy_now_price_eur,
      vehicle:vehicles!vehicle_id ( id, year, make, model, trim, vin, status, sold_at, location_city, location_country )
    `)
    .eq("id", id)
    .single();

  if (!auctionRow) {
    if (isMissingRow(error)) redirect(LISTING_UNAVAILABLE_URL);
    throw new Error(`auction ${id}: ${error?.message}`);
  }

  const a = auctionRow as unknown as WonAuctionRow;
  const v = a.vehicle;
  const phase = auctionPhase(a);

  // Resolve the top bidder so a naturally-ended auction whose winner_id hasn't
  // been written yet still recognises its winner.
  const { data: top } = await supabase
    .from("bids")
    .select("bidder_id, amount_eur")
    .eq("auction_id", a.id)
    .order("amount_eur", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const topBidderId = (top?.bidder_id as string | undefined) ?? null;
  const topAmount = top?.amount_eur != null ? Number(top.amount_eur) : null;

  const isWinner =
    a.winner_id === user.id ||
    (phase === "ended" && topBidderId != null && topBidderId === user.id);
  const hammerEur = (a.current_bid_eur ?? a.buy_now_price_eur ?? topAmount ?? 0) as number;

  // Make the win durable for the dashboard / future loads.
  if (phase === "ended" && a.status === "active") {
    after(() => settleEndedAuctions([a.id]));
  }

  // Pull the auto-generated invoice (if any) so we can offer confirm / Pay Now,
  // and hand the page the STORED order so it shows what the database holds.
  let invoice: InvoiceRow | null = null;
  if (isWinner) {
    const { data: inv } = await supabase
      .from("invoices")
      .select(`
        id, status, invoice_number, created_at, payment_confirmed_at,
        amount_eur, platform_fee_eur, total_eur, shipping_method, shipping_port, shipping_eur, shipping_distance_km,
        extras, shipping_line1, shipping_line2, shipping_city, shipping_postal_code, shipping_country,
        shipping_latitude, shipping_longitude
      `)
      .eq("auction_id", a.id)
      .eq("buyer_id", user.id)
      .maybeSingle();
    invoice = (inv as InvoiceRow | null) ?? null;
  }
  const invoiceId = invoice && invoice.status !== "paid" ? invoice.id : null;
  const stored: StoredOrder | null = invoice
    ? {
        status: invoice.status,
        amountEur: Number(invoice.amount_eur),
        feeEur: Number(invoice.platform_fee_eur),
        totalEur: Number(invoice.total_eur),
        shippingMethod: invoice.shipping_method === "door_to_door" || invoice.shipping_method === "standard"
          ? invoice.shipping_method : null,
        shippingPort: invoice.shipping_port ?? null,
        shippingEur: invoice.shipping_eur != null ? Number(invoice.shipping_eur) : null,
        distanceKm: invoice.shipping_distance_km,
        extras: Array.isArray(invoice.extras) ? invoice.extras : [],
        address: invoice.shipping_method === "door_to_door"
          ? {
              line1: invoice.shipping_line1 ?? "",
              line2: invoice.shipping_line2 ?? "",
              city: invoice.shipping_city ?? "",
              postalCode: invoice.shipping_postal_code ?? "",
              country: invoice.shipping_country ?? "",
              lat: invoice.shipping_latitude != null ? Number(invoice.shipping_latitude) : null,
              lon: invoice.shipping_longitude != null ? Number(invoice.shipping_longitude) : null,
            }
          : null,
      }
    : null;
  // Login-free PDF link (7 days) for "Share via email" — the plain /pdf URL
  // needs a session the recipient doesn't have.
  const sharePdfUrl = invoice ? signedInvoicePdfUrl(invoice.id) : null;

  // Order-lifecycle timeline (sold → picked_up → in_transit → delivered).
  let statusEvents: StatusEvent[] = [];
  if (isWinner && v) {
    const { data: ev } = await supabase
      .from("vehicle_status_events")
      .select("status, note, created_at")
      .eq("vehicle_id", v.id)
      .in("status", TIMELINE_STEPS as unknown as string[])
      .order("created_at", { ascending: true });
    statusEvents = (ev as StatusEvent[] | null) ?? [];
  }
  const timelineLabels: Record<TimelineStatus, string> = {
    sold: t("sold"),
    picked_up: t("pickedUp"),
    in_transit: t("inTransit"),
    delivered: t("delivered"),
  };

  return (
    <div className="bg-grey-50 py-12 sm:py-16">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Celebration banner */}
        <div className="rounded-3xl border border-success-200 bg-gradient-to-br from-success-600 to-success-700 p-8 text-center text-white shadow-lg sm:p-10">
          <div className="mx-auto grid size-16 place-items-center rounded-full bg-white/15 ring-2 ring-white/25">
            <Trophy className="size-9 text-white" />
          </div>
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight sm:text-4xl">
            {!isWinner ? tp("headingClosed") : biddingEnabled ? tp("headingWonAuction") : tp("heading")}
          </h1>
          {v && (
            <p className="mt-2 text-base font-semibold text-white/95">
              {v.year} {v.make} {v.model}{v.trim ? ` ${v.trim}` : ""}
            </p>
          )}
          {/* The 36-hour reminder only while the order is still open and
              payment has not been declared yet. */}
          {isWinner && invoice?.status === "pending" && !invoice.payment_confirmed_at && (
            <p className="mt-2 text-sm text-white/90">{tp("confirmWithin")}</p>
          )}
        </div>

        {isWinner && v && (
          <StatusTimeline
            title={t("orderStatus")}
            labels={timelineLabels}
            currentStatus={v.status ?? null}
            soldAtIso={v.sold_at ?? null}
            events={statusEvents}
            locale={locale}
          />
        )}

        {isWinner && v && (
          <WonInvoice
            vehicle={{
              id: v.id,
              year: v.year,
              make: v.make,
              model: v.model,
              trim: v.trim ?? null,
              vin: v.vin ?? "",
              city: v.location_city,
              country: v.location_country,
            }}
            hammerEur={hammerEur}
            userEmail={user.email ?? null}
            invoiceId={invoice?.id ?? null}
            invoiceNumber={invoice?.invoice_number ?? null}
            createdAtIso={invoice?.created_at ?? null}
            confirmedAtIso={invoice?.payment_confirmed_at ?? null}
            stored={stored}
            orderKey={invoice ? orderKey(invoice) : null}
            initialChoice={initialChoice}
            sharePdfUrl={sharePdfUrl}
            delivered={v.status === "delivered"}
          />
        )}

        {!isWinner && (
          <div className="rounded-2xl border border-grey-200 bg-white p-8 text-center shadow-sm">
            <CheckCircle2 className="mx-auto size-8 text-grey-400" />
            <p className="mt-3 text-grey-600">{tp("closedBody")}</p>
          </div>
        )}

        {isWinner && invoiceId && isStripeConfigured() && (
          <div className="rounded-2xl border border-brand-100 bg-brand-50/60 p-5">
            <PayNowButton invoiceId={invoiceId} stripeConfigured />
          </div>
        )}

        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            href={v ? `/vehicle/${v.id}` : `/auction/${id}`}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 px-5")}
          >
            {tp("viewListing")}
          </Link>
          <Link
            href="/dashboard"
            className={cn(buttonVariants({ variant: "default", size: "lg" }), "h-11 px-5")}
          >
            {tp("viewDashboard")}
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}
