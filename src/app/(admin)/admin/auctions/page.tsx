import Link from "next/link";
import { Gavel, ExternalLink, Filter } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Breadcrumbs } from "@/components/shared/Breadcrumbs";
import { LoadMoreLink } from "@/components/admin/LoadMoreLink";
import { createClient } from "@/lib/supabase/server";
import { getAppSettings } from "@/lib/settings";
import { formatEur, formatRelativeTime } from "@/lib/utils";
import type { AuctionStatus } from "@/types";

export const metadata = { title: "Listings · Admin" };

const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: "all",       label: "All statuses" },
  { value: "scheduled", label: "Scheduled" },
  { value: "active",    label: "Active" },
  { value: "ended",     label: "Ended" },
  { value: "sold",      label: "Sold" },
  { value: "cancelled", label: "Cancelled" },
];

const STATUS_STYLE: Record<AuctionStatus, string> = {
  scheduled: "bg-brand-50 text-brand-700 ring-brand-100",
  active:    "bg-success-50 text-success-700 ring-success-100",
  ended:     "bg-grey-100 text-grey-700 ring-grey-200",
  sold:      "bg-warning-50 text-warning-700 ring-warning-100",
  cancelled: "bg-error-50 text-error-700 ring-error-100",
};

interface SearchParams { status?: string; show?: string }

type AdminAuctionRow = {
  id: string; status: string; start_time: string; end_time: string;
  starting_price_eur: number; current_bid_eur: number | null; buy_now_price_eur: number | null; reserve_price_eur: number | null;
  bid_count: number; bidder_count: number | null; winner_id: string | null;
  vehicle: { id: string; year: number; make: string; model: string; vin: string; location_city: string | null } | null;
  winner: { id: string; full_name: string | null; company_name: string | null; email: string | null } | null;
};

export default async function AdminAuctionsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  // Fixed-price marketplace: each row is a 7-day listing (active = live, ended = expired).
  const { biddingEnabled } = await getAppSettings();
  const noun = biddingEnabled ? "Auctions" : "Listings";
  // eslint-disable-next-line react-hooks/purity -- server component: one timestamp per request
  const nowMs = Date.now();
  const statusLabel = (status: string, end?: string | null) =>
    biddingEnabled ? status
    : status === "ended" ? "expired"
    : status === "active" ? (end && new Date(end).getTime() > nowMs ? "live" : "expired")
    : status;
  const show = Math.min(Math.max(Number(sp.show) || 20, 20), 5000);
  const statusFilter = sp.status && sp.status !== "all" ? sp.status : null;

  let query = supabase
    .from("auctions")
    .select(`
      id, status, start_time, end_time, starting_price_eur, current_bid_eur,
      buy_now_price_eur, reserve_price_eur, bid_count, bidder_count, winner_id,
      vehicle:vehicles!vehicle_id ( id, year, make, model, vin, location_city ),
      winner:profiles!winner_id ( id, full_name, company_name, email )
    `)
    .order("end_time", { ascending: false });

  if (statusFilter) query = query.eq("status", statusFilter);
  query = query.range(0, show - 1);

  // Per-status counts via head-only queries (indexed on auctions.status) so we
  // never scan the whole table just to render the filter chips.
  const STATUSES = ["scheduled", "active", "ended", "sold", "cancelled"] as const;
  const [{ data: rowsRaw }, allCount, ...statusCounts] = await Promise.all([
    query,
    supabase.from("auctions").select("id", { count: "exact", head: true }),
    ...STATUSES.map((s) => supabase.from("auctions").select("id", { count: "exact", head: true }).eq("status", s)),
  ]);
  const rows = (rowsRaw ?? []) as unknown as AdminAuctionRow[];

  const countByStatus: Record<string, number> = { all: allCount.count ?? 0 };
  STATUSES.forEach((s, i) => { countByStatus[s] = statusCounts[i].count ?? 0; });
  const total = statusFilter ? (countByStatus[statusFilter] ?? 0) : countByStatus.all;

  return (
    <div className="px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <Breadcrumbs className="mb-5" items={[{ label: noun }]} />
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-3 text-3xl font-extrabold tracking-tight text-grey-900">
            <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
              <Gavel className="size-5" />
            </span>
            {noun}
          </h1>
          <p className="mt-2 text-grey-600">
            {total} {statusFilter ? `${statusLabel(statusFilter)} ` : ""}{noun.toLowerCase()}
          </p>
        </div>
      </header>

      {/* Status filter chips */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Filter className="size-4 text-grey-400" />
        {STATUS_OPTIONS.map((opt) => {
          const active = (sp.status ?? "all") === opt.value;
          const count = countByStatus[opt.value] ?? 0;
          return (
            <Link
              key={opt.value}
              href={opt.value === "all" ? "/admin/auctions" : `/admin/auctions?status=${opt.value}`}
              className={
                "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors " +
                (active
                  ? "border-brand-600 bg-brand-600 text-white"
                  : "border-grey-200 bg-white text-grey-700 hover:border-grey-300")
              }
            >
              {biddingEnabled ? opt.label : opt.value === "active" ? "Live" : opt.value === "ended" ? "Expired" : opt.label}
              <span className={
                "rounded-full px-1.5 text-[10px] " +
                (active ? "bg-white/20 text-white" : "bg-grey-100 text-grey-600")
              }>{count}</span>
            </Link>
          );
        })}
      </div>

      <div className="rounded-2xl border border-grey-200 bg-white shadow-xs">
        <Table>
          <TableHeader>
            <TableRow className="bg-grey-50/60 [&>th]:px-5 [&>th]:py-3 [&>th]:text-xs [&>th]:font-semibold [&>th]:uppercase [&>th]:tracking-wide [&>th]:text-grey-500">
              <TableHead>Vehicle</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden lg:table-cell">Start</TableHead>
              <TableHead className="hidden lg:table-cell">End</TableHead>
              <TableHead className="hidden 2xl:table-cell text-right">Start price</TableHead>
              <TableHead className="text-right">{biddingEnabled ? "Current bid" : "Price"}</TableHead>
              {biddingEnabled && <TableHead className="hidden 2xl:table-cell text-right">Bids</TableHead>}
              <TableHead className="hidden 2xl:table-cell">{biddingEnabled ? "Winner" : "Buyer"}</TableHead>
              <TableHead className="w-12"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} className="px-5 py-12 text-center text-grey-500">
                  No auctions match this filter.
                </TableCell>
              </TableRow>
            )}
            {rows.map((a) => {
              const v = a.vehicle;
              const w = a.winner;
              return (
                <TableRow key={a.id} className="[&>td]:px-5 [&>td]:py-3.5">
                  <TableCell>
                    {v ? (
                      <Link
                        href={`/admin/vehicles/${v.id}`}
                        className="block font-medium text-grey-900 hover:text-brand-700"
                      >
                        {v.year} {v.make} {v.model}
                      </Link>
                    ) : "—"}
                    {v && <p className="max-w-[200px] truncate text-[11px] text-grey-500">{v.location_city} · {v.vin}</p>}
                  </TableCell>
                  <TableCell>
                    <Badge className={`${STATUS_STYLE[a.status as AuctionStatus] ?? "bg-grey-100 text-grey-700 ring-grey-200"} ring-1 capitalize`}>
                      {statusLabel(a.status, a.end_time)}
                    </Badge>
                    {!biddingEnabled && v && statusLabel(a.status, a.end_time) === "expired" && (
                      <Link href={`/admin/vehicles/${v.id}`} className="mt-1 block text-[11px] font-medium text-brand-700 hover:underline">Relist →</Link>
                    )}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell text-xs text-grey-600">
                    {a.start_time ? formatRelativeTime(a.start_time) : "—"}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell text-xs text-grey-600">
                    {a.end_time ? formatRelativeTime(a.end_time) : "—"}
                  </TableCell>
                  <TableCell className="hidden 2xl:table-cell text-right text-sm tabular-nums text-grey-700">
                    {formatEur(a.starting_price_eur)}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums text-grey-900">
                    {formatEur(biddingEnabled ? a.current_bid_eur : a.buy_now_price_eur)}
                  </TableCell>
                  {biddingEnabled && (
                    <TableCell className="hidden 2xl:table-cell text-right text-sm">
                      <span className="font-semibold text-grey-900">{a.bid_count ?? 0}</span>
                      <span className="ml-1 text-[11px] text-grey-500">/ {a.bidder_count ?? 0} bidders</span>
                    </TableCell>
                  )}
                  <TableCell className="hidden 2xl:table-cell text-sm">
                    {w ? (
                      <span className="block max-w-[180px] truncate font-medium text-grey-900">
                        {w.company_name ?? w.full_name ?? w.email}
                      </span>
                    ) : (
                      <span className="text-grey-400">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Link
                      href={biddingEnabled || !v ? `/auction/${a.id}` : `/vehicle/${v.id}`}
                      aria-label={biddingEnabled ? "View auction" : "View listing"}
                      className="grid size-7 place-items-center rounded-md text-grey-400 transition-colors hover:bg-grey-100 hover:text-brand-700"
                    >
                      <ExternalLink className="size-3.5" />
                    </Link>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <LoadMoreLink basePath="/admin/auctions" params={{ status: sp.status }} shown={rows.length} total={total} />
    </div>
  );
}
