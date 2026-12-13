"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Minus, Plus, Gavel, ShoppingCart, MessageSquare, TrendingUp, Trophy, ArrowRight, ShieldAlert } from "lucide-react";
import { useEffect, useMemo, useState, type ComponentProps } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader,
  DialogTitle, DialogTrigger, DialogClose,
} from "@/components/ui/dialog";
import { AuctionCountdown } from "./AuctionCountdown";
import { toast } from "@/components/ui/toast";

import { bidIncrement } from "@/lib/constants";
import { useTranslations } from "@/i18n/provider";
import { useAuction } from "@/hooks/useAuction";
import { useCurrency } from "@/lib/currency";
import { CurrencyPills } from "@/components/buyer/CurrencyPills";
import { auctionPhase, cn, formatRelativeTime, initials } from "@/lib/utils";
import {
  placeBidAction,
  buyNowAction,
  placeCounterOfferAction,
} from "@/app/(buyer)/auction/actions";
import type { Auction, BidWithBidder, KycStatus } from "@/types";

// Euro-prefixed numeric field. A flex "input group": the € is a real inline
// element to the left of a borderless input, so the symbol always sits beside
// the field — it can never wrap onto its own line the way an absolutely
// positioned overlay could.
function EuroInput({
  heightClass = "h-11",
  textClass = "text-base",
  className,
  ...props
}: ComponentProps<typeof Input> & { heightClass?: string; textClass?: string }) {
  return (
    <div className={cn(
      "flex items-center gap-1 rounded-lg border border-input bg-transparent pl-3 transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
      heightClass,
      className,
    )}>
      <span className="select-none text-grey-400">€</span>
      <Input
        {...props}
        className={cn(
          "h-full flex-1 border-0 bg-transparent px-0 pr-3 shadow-none tabular-nums focus-visible:border-0 focus-visible:ring-0",
          textClass,
        )}
      />
    </div>
  );
}

export function BidPanel({
  auction: initialAuction,
  bids: initialBids,
  buyNowPriceEur,
  isAuthenticated,
  currentUserId,
  vehicleTitle,
  kycStatus,
}: {
  auction: Auction;
  bids: BidWithBidder[];
  buyNowPriceEur: number | null;
  isAuthenticated: boolean;
  currentUserId: string | null;
  vehicleTitle: string;
  kycStatus: KycStatus | null;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { format } = useCurrency();
  const { auction, bids } = useAuction({ initialAuction, initialBids });

  const currentBid = auction.current_bid_eur ?? auction.starting_price_eur;
  const minNext = currentBid + bidIncrement(currentBid);

  // Numeric inputs are held as STRINGS so the field can be cleared completely
  // while typing (a number-typed value snaps an empty field back to "0", which
  // is the "can't delete the zero" bug). We coerce to a number on use/submit.
  const [amountStr, setAmountStr] = useState<string>(String(minNext));
  const [submitting, setSubmitting] = useState(false);
  const [buying, setBuying] = useState(false);
  const [buyOpen, setBuyOpen] = useState(false);

  // Proxy / counter-offer state
  const [proxyOn, setProxyOn] = useState(false);
  const [proxyMaxStr, setProxyMaxStr] = useState<string>(String(minNext + 5_000));
  const [counterOpen, setCounterOpen] = useState(false);
  const [counterAmountStr, setCounterAmountStr] = useState<string>(String(currentBid));
  const [counterMessage, setCounterMessage] = useState("");
  const [counterSubmitting, setCounterSubmitting] = useState(false);

  const amount = Number(amountStr);
  const proxyMax = Number(proxyMaxStr);
  const counterAmount = Number(counterAmountStr);

  // When a live bid raises the minimum, keep a *non-empty* input legal — but
  // never clobber an empty field the user is mid-edit on. (Adjusted during
  // render when the props change — React's pattern for prop-derived state.)
  const [seen, setSeen] = useState({ minNext, currentBid });
  if (seen.minNext !== minNext || seen.currentBid !== currentBid) {
    setSeen({ minNext, currentBid });
    setAmountStr((s) => (s !== "" && Number(s) < minNext ? String(minNext) : s));
    setProxyMaxStr((s) => (s !== "" && Number(s) < minNext + 1000 ? String(minNext + 5_000) : s));
    setCounterAmountStr((s) => (s !== "" && Number(s) < currentBid ? String(currentBid) : s));
  }

  const isWinning = useMemo(
    () => currentUserId != null && bids[0]?.bidder_id === currentUserId,
    [bids, currentUserId],
  );
  const userHasBid = useMemo(
    () => currentUserId != null && bids.some((b) => b.bidder_id === currentUserId),
    [bids, currentUserId],
  );

  // Local clock so the panel flips to its ended state the moment end_time
  // passes — disabling inputs, hiding Buy Now, and surfacing the won/lost
  // banner without waiting for a reload or a realtime event.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const auctionEnded = auctionPhase(auction, now) === "ended";
  // Signed-in but unverified buyers can browse the auction but not participate.
  const kycBlocked = isAuthenticated && kycStatus !== "verified";

  const placeBid = async () => {
    if (!isAuthenticated) {
      toast.err("Sign in required", "Sign in to place a bid.");
      return;
    }
    if (amount < minNext) {
      toast.err("Bid too low", `Minimum next bid is ${format(minNext)}.`);
      return;
    }
    if (proxyOn && proxyMax < amount) {
      toast.err("Proxy max too low", "Proxy maximum must be at least your bid amount.");
      return;
    }
    setSubmitting(true);
    const res = await placeBidAction({
      auctionId:   auction.id,
      amountEur:   amount,
      proxyMaxEur: proxyOn ? proxyMax : null,
    });
    setSubmitting(false);
    if (!res.ok) {
      toast.err(t("auction.bidFailed", { error: res.error ?? "Unknown error" }));
      return;
    }
    if (proxyOn) {
      toast.ok("Proxy bid placed", `We'll auto-bid up to ${format(proxyMax)} on your behalf.`);
    } else {
      toast.ok(t("auction.bidPlaced"), `${format(amount)} on ${vehicleTitle}`);
    }
  };

  const buyNow = async () => {
    setBuying(true);
    const res = await buyNowAction({ auctionId: auction.id });
    setBuying(false);
    setBuyOpen(false);
    if (!res.ok) {
      toast.err("Purchase failed", res.error);
      return;
    }
    toast.ok("You won!", `Redirecting to confirmation…`);
    router.push(`/auction/${auction.id}/won`);
  };

  const placeCounter = async () => {
    if (!isAuthenticated) {
      toast.err("Sign in required", "Sign in to make an offer.");
      return;
    }
    if (counterAmount <= 0) {
      toast.err("Offer too low", "Enter a positive amount.");
      return;
    }
    setCounterSubmitting(true);
    const res = await placeCounterOfferAction({
      auctionId: auction.id,
      amountEur: counterAmount,
      message:   counterMessage.trim() || undefined,
    });
    setCounterSubmitting(false);
    setCounterOpen(false);
    if (!res.ok) {
      toast.err("Couldn't send offer", res.error);
      return;
    }
    toast.ok("Counter-offer sent", `Our team will review and respond within 48h.`);
  };

  const adjust = (delta: 1 | -1) => {
    setAmountStr((s) => {
      const base = Number(s) || minNext;
      return String(Math.max(minNext, base + delta * bidIncrement(base)));
    });
  };

  return (
    <div className="space-y-4">
      {/* Outcome banner once the auction has ended. */}
      {auctionEnded && (
        isWinning ? (
          <div className="rounded-2xl border border-success-200 bg-gradient-to-br from-success-600 to-success-700 p-5 text-white shadow-md">
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/15 ring-2 ring-white/25">
                <Trophy className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="text-base font-extrabold leading-tight">{t("auction.wonTitle")}</p>
                <p className="mt-0.5 truncate text-sm text-white/90">{vehicleTitle}</p>
              </div>
            </div>
            <Link
              href={`/auction/${auction.id}/won`}
              className={cn(
                buttonVariants({ variant: "default", size: "lg" }),
                "mt-4 h-11 w-full justify-center bg-white text-success-700 hover:bg-white/90",
              )}
            >
              {t("auction.wonCta")}
              <ArrowRight className="size-4" />
            </Link>
          </div>
        ) : userHasBid ? (
          <div className="rounded-2xl border border-warning-200 bg-warning-50 p-5 text-center shadow-xs">
            <p className="text-sm font-bold text-grey-900">{t("auction.outbidEnded")}</p>
            <p className="mt-1 text-xs text-grey-600">{vehicleTitle}</p>
          </div>
        ) : (
          <div className="rounded-2xl border border-grey-200 bg-grey-50 p-5 text-center shadow-xs">
            <p className="text-sm font-bold text-grey-900">{t("auction.endedNoBid")}</p>
          </div>
        )
      )}

      <div className="rounded-2xl border border-grey-200 bg-white p-6 shadow-md">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-grey-500">
              {t("auction.currentBid")}
            </p>
            <p className="mt-1 text-3xl font-extrabold text-grey-900 sm:text-4xl tabular-nums">
              {format(currentBid)}
            </p>
          </div>
          {userHasBid && (
            <Badge className={cn(
              "ring-1",
              isWinning
                ? "bg-success-50 text-success-700 ring-success-100"
                : "bg-warning-50 text-warning-700 ring-warning-100",
            )}>
              {isWinning ? t("auction.winning") : t("auction.outbid")}
            </Badge>
          )}
        </div>
        <div className="mt-3">
          <CurrencyPills />
        </div>

        <div className="mt-2 flex items-center gap-3 text-sm text-grey-500">
          <span>{t("auction.bidCount", { count: auction.bid_count })}</span>
          <span aria-hidden>·</span>
          <span>{t("auction.bidderCount", { count: auction.bidder_count })}</span>
        </div>

        <div className="mt-6">
          <AuctionCountdown endTime={auction.end_time} />
        </div>

        {/* ----- Bid input ----- */}
        <div className="mt-6 border-t border-grey-100 pt-6">
          {kycBlocked && !auctionEnded ? (
            <div className="rounded-xl border border-warning-200 bg-warning-50 p-4 text-center">
              <ShieldAlert className="mx-auto h-6 w-6 text-warning-600" />
              <p className="mt-2 text-sm font-bold text-grey-900">
                {kycStatus === "rejected" ? t("kyc.rejectedTitle") : t("kyc.bidLockedPendingTitle")}
              </p>
              <p className="mt-1 text-xs text-grey-600">
                {kycStatus === "rejected" ? t("kyc.bidLockedRejectedBody") : t("kyc.bidLockedPendingBody")}
              </p>
              <Link
                href="/pending-verification"
                className={cn(buttonVariants({ variant: "default", size: "lg" }), "mt-4 h-11 w-full text-base")}
              >
                {t("kyc.bidLockedCta")}
              </Link>
            </div>
          ) : (
          <>
          <p className="text-xs font-semibold uppercase tracking-wide text-grey-500">
            {t("auction.yourBid")}
          </p>
          <p className="mt-1 text-xs text-grey-500">
            {t("auction.minBid", { price: format(minNext) })}
          </p>
          <div className="mt-3 flex gap-2">
            <Button variant="outline" size="icon-lg" aria-label="Decrease" onClick={() => adjust(-1)} disabled={!isAuthenticated || submitting || auctionEnded}>
              <Minus className="size-4" />
            </Button>
            <EuroInput
              className="flex-1"
              type="number"
              inputMode="numeric"
              value={amountStr}
              min={minNext}
              step={bidIncrement(currentBid)}
              onChange={(e) => setAmountStr(e.currentTarget.value)}
              disabled={!isAuthenticated || submitting || auctionEnded}
            />
            <Button variant="outline" size="icon-lg" aria-label="Increase" onClick={() => adjust(1)} disabled={!isAuthenticated || submitting || auctionEnded}>
              <Plus className="size-4" />
            </Button>
          </div>

          {/* Proxy / maximum bidding */}
          {isAuthenticated && !auctionEnded && (
            <div className="mt-3 rounded-lg border border-grey-200 bg-grey-50/60 p-3">
              <label className="flex items-center gap-2 text-sm font-medium text-grey-800">
                <input
                  type="checkbox"
                  className="size-4 rounded border-grey-300 text-brand-600"
                  checked={proxyOn}
                  onChange={(e) => setProxyOn(e.currentTarget.checked)}
                  disabled={submitting}
                />
                <TrendingUp className="size-3.5 text-brand-600" />
                Set maximum bid (auto-outbid up to)
              </label>
              {proxyOn && (
                <div className="mt-2">
                  <EuroInput
                    heightClass="h-10"
                    textClass="text-sm"
                    type="number"
                    inputMode="numeric"
                    value={proxyMaxStr}
                    min={amount}
                    step={500}
                    onChange={(e) => setProxyMaxStr(e.currentTarget.value)}
                    disabled={submitting}
                  />
                  <p className="mt-1 text-[11px] text-grey-500">
                    We&apos;ll auto-bid €500 at a time on your behalf up to {format(proxyMax)}. Other bidders won&apos;t see your limit.
                  </p>
                </div>
              )}
            </div>
          )}

          {auctionEnded ? (
            <Button disabled size="lg" className="mt-3 h-12 w-full text-base">
              Auction ended
            </Button>
          ) : !isAuthenticated ? (
            <Link
              href={`/login?next=/auction/${auction.id}`}
              className={cn(buttonVariants({ variant: "default", size: "lg" }), "mt-3 h-12 w-full text-base")}
            >
              {t("auction.signInToBid")}
            </Link>
          ) : (
            <Button
              onClick={placeBid}
              disabled={submitting || amount < minNext}
              size="lg"
              className="mt-3 h-12 w-full text-base"
            >
              <Gavel className="size-4" />
              {submitting ? t("common.loading") : t("auction.placeBid")}
            </Button>
          )}

          {buyNowPriceEur != null && isAuthenticated && !auctionEnded && (
            <Dialog open={buyOpen} onOpenChange={setBuyOpen}>
              <DialogTrigger render={
                <Button variant="outline" size="lg" className="mt-2 h-12 w-full text-base">
                  <ShoppingCart className="size-4" />
                  {t("auction.buyNowFor", { price: format(buyNowPriceEur) })}
                </Button>
              } />
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>End the auction with Buy Now?</DialogTitle>
                  <DialogDescription>
                    You are about to purchase <span className="font-semibold text-grey-900">{vehicleTitle}</span> for{" "}
                    <span className="font-semibold text-grey-900">{format(buyNowPriceEur)}</span>.
                    This closes the auction immediately — other bidders will not be able to outbid you.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose render={
                    <Button variant="outline" disabled={buying}>{t("common.cancel")}</Button>
                  } />
                  <Button onClick={buyNow} disabled={buying}>
                    {buying ? t("common.loading") : t("auction.confirmBuyNow")}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}

          {/* Counter offer */}
          {isAuthenticated && !auctionEnded && (
            <Dialog open={counterOpen} onOpenChange={setCounterOpen}>
              <DialogTrigger render={
                <Button variant="ghost" size="sm" className="mt-2 h-9 w-full text-xs">
                  <MessageSquare className="size-3.5" />
                  Make counter-offer
                </Button>
              } />
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle>Send a counter-offer</DialogTitle>
                  <DialogDescription>
                    Propose a private price to our sales team. They&apos;ll review and respond within 48 hours.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <label className="block text-sm">
                    <span className="block mb-1 text-xs font-medium text-grey-700">Your offer (EUR)</span>
                    <EuroInput
                      type="number"
                      inputMode="numeric"
                      value={counterAmountStr}
                      min={1}
                      step={500}
                      onChange={(e) => setCounterAmountStr(e.currentTarget.value)}
                    />
                  </label>
                  <label className="block text-sm">
                    <span className="block mb-1 text-xs font-medium text-grey-700">Message (optional)</span>
                    <Textarea
                      rows={3}
                      value={counterMessage}
                      onChange={(e) => setCounterMessage(e.currentTarget.value)}
                      placeholder="Any context for our team?"
                    />
                  </label>
                </div>
                <DialogFooter>
                  <DialogClose render={
                    <Button variant="outline" disabled={counterSubmitting}>Cancel</Button>
                  } />
                  <Button onClick={placeCounter} disabled={counterSubmitting}>
                    {counterSubmitting ? "Sending…" : "Send offer"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
          </>
          )}
        </div>
      </div>

      {/* ----- Bid history ----- */}
      <div className="rounded-2xl border border-grey-200 bg-white shadow-xs">
        <div className="border-b border-grey-100 px-5 py-3">
          <h3 className="text-sm font-bold text-grey-900">
            {t("auction.history")}
          </h3>
        </div>
        {bids.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-grey-500">
            {t("common.noBids")} — {vehicleTitle}
          </p>
        ) : (
          <ul className="max-h-96 overflow-y-auto scrollbar-thin">
            {bids.map((b, i) => (
              <li
                key={b.id}
                className={cn(
                  "flex items-center justify-between gap-3 px-5 py-3 text-sm",
                  i !== bids.length - 1 && "border-b border-grey-100",
                  i === 0 && "bg-success-50/40",
                )}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar className="size-7">
                    <AvatarImage src={b.bidder?.avatar_url ?? undefined} />
                    <AvatarFallback className="bg-brand-100 text-[11px] font-semibold text-brand-700">
                      {initials(b.bidder?.full_name ?? b.bidder?.company_name)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-grey-900">
                      {b.bidder?.company_name ?? b.bidder?.full_name ?? "Bidder"}
                      {b.is_proxy && <span className="ml-1.5 text-[10px] font-semibold uppercase text-brand-700">· proxy</span>}
                    </p>
                    <p className="truncate text-[11px] text-grey-500">
                      {b.bidder?.country} · {formatRelativeTime(b.created_at)}
                    </p>
                  </div>
                </div>
                <p className="shrink-0 text-sm font-bold tabular-nums text-grey-900">
                  {format(b.amount_eur)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
