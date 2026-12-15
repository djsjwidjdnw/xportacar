"use client";

// Invoice + two-step payment flow shown on /auction/[id]/won.
// Step 1: confirm intent to pay within 36 HOURS of winning.
// Step 2: once confirmed, complete the wire transfer within 5 WORKING DAYS.
//
// Money: every amount here is computed with the same rules the server uses
// (finalize_my_invoice(), mirrored by serverShippingEur()/serverPriceExtras()
// in src/lib/distance.ts), and once the buyer has confirmed, the page starts
// from the STORED order (method, address, extras, totals) — so the page, the
// PDF, the email and the database show the same figures, including after a
// reload. A paid or cancelled invoice can no longer be changed, and neither can
// a confirmed order once the buyer has declared payment (migration 045: the
// database refuses with ORDER_LOCKED; admins can still edit it). Payment can
// only be declared once the order on screen is confirmed.

import { useEffect, useMemo, useRef, useState, useTransition, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Building2, CheckCircle2, Clock, Download, Eye, Lock, Mail, MapPin, Receipt } from "lucide-react";

import { CurrencyPills } from "@/components/buyer/CurrencyPills";
import { CustomsDisclaimer } from "@/components/shared/CustomsDisclaimer";
import { PaymentProofDialog } from "@/components/buyer/PaymentProofDialog";
import {
  AddressAutocomplete, EMPTY_DELIVERY_ADDRESS, countryName,
  type DeliveryAddress,
} from "@/components/buyer/AddressAutocomplete";
import { ShippingOptions, parseChoice, rememberShippingChoice, rememberedChoiceRaw, type ShippingChoice } from "@/components/vehicle/ShippingOptions";
import { describeMethod, PORT_FLAT_EUR, TUV_EUR } from "@/lib/shipping";
import { serverShippingEur, PLATFORM_FEE_PCT } from "@/lib/distance";
import { finalizeInvoiceShippingAction } from "@/app/(buyer)/auction/[id]/won/actions";
import { toast } from "@/components/ui/toast";
import { useCurrency } from "@/lib/currency";
import { useLocale, useTranslations } from "@/i18n/provider";
import { regionName } from "@/lib/utils";

const CONFIRM_WINDOW_HOURS = 36;
const PAYMENT_WORKING_DAYS = 5;

/** What the database holds for this invoice (null until the order is confirmed). */
export interface StoredOrder {
  status: string;                          // pending | paid | cancelled
  amountEur: number;
  feeEur: number;
  totalEur: number;
  shippingMethod: "standard" | "door_to_door" | null;
  /** RoRo port of a confirmed standard order (043); null before or for door-to-door. */
  shippingPort?: string | null;
  shippingEur: number | null;
  distanceKm: number | null;
  extras: { name: string; price_eur: number }[];
  address: DeliveryAddress | null;
}

function addWorkingDays(from: Date, n: number): Date {
  const d = new Date(from.getTime());
  let added = 0;
  while (added < n) {
    d.setDate(d.getDate() + 1);
    const day = d.getDay();
    if (day !== 0 && day !== 6) added += 1;
  }
  return d;
}

const isTuvExtra = (name: string) => /t[üu]v|german registration/i.test(name);

/** The choice the database holds for a confirmed order. */
function storedChoiceOf(stored: StoredOrder): ShippingChoice {
  return {
    method: stored.shippingMethod === "door_to_door" ? { kind: "door" } : { kind: "port", port: stored.shippingPort ?? "Hamburg" },
    tuv: stored.extras.some((e) => isTuvExtra(e.name)),
  };
}

const sameAddress = (a: DeliveryAddress | null, b: DeliveryAddress) =>
  !!a && a.line1 === b.line1 && a.line2 === b.line2 && a.city === b.city &&
  a.postalCode === b.postalCode && a.country === b.country;

/** Is this selection the confirmed order the database holds? (The port counts
 *  too: a port-only change used to read as "saved" and could not be saved.) */
function matchesStored(stored: StoredOrder | null, sel: ShippingChoice, address: DeliveryAddress): boolean {
  return !!stored?.shippingMethod &&
    stored.shippingMethod === (sel.method.kind === "door" ? "door_to_door" : "standard") &&
    (sel.method.kind === "door" ||
      (stored.shippingPort ?? "Hamburg").toLowerCase() === sel.method.port.toLowerCase()) &&
    stored.extras.some((e) => isTuvExtra(e.name)) === sel.tuv &&
    (sel.method.kind !== "door" || sameAddress(stored.address, address));
}

/** Reload the page's data when the tab comes back into view (at most every 20 s). */
const REFRESH_ON_SHOW_MS = 20_000;

const noopSubscribe = () => () => {};
const DEFAULT_CHOICE: ShippingChoice = { method: { kind: "port", port: "Hamburg" }, tuv: false };
export function WonInvoice({
  vehicle, hammerEur, userEmail,
  invoiceId, invoiceNumber, createdAtIso, confirmedAtIso,
  stored, orderKey, initialChoice, sharePdfUrl, delivered = false,
}: {
  vehicle: { id?: string; year: number; make: string; model: string; trim?: string | null; vin: string; city: string; country: string };
  hammerEur: number;
  userEmail: string | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  createdAtIso: string | null;
  confirmedAtIso: string | null;
  stored: StoredOrder | null;
  /** orderKey() of the stored invoice: declaring payment is refused if it changed meanwhile. */
  orderKey: string | null;
  /** The choice made on the vehicle page, used until an order is confirmed. */
  initialChoice?: ShippingChoice | null;
  /** Signed, login-free PDF link (7 days) for "Share via email". */
  sharePdfUrl: string | null;
  /** The car has been delivered: the paid card no longer promises updates. */
  delivered?: boolean;
}) {
  const t = useTranslations("invoice");
  const ts = useTranslations("shipping");
  const tPurchase = useTranslations("purchase");
  const locale = useLocale();
  const router = useRouter();
  const { format } = useCurrency();

  // Start from the stored order when there is one, else from the choice made
  // on the vehicle page (it used to reset to Hamburg / no TÜV here).
  // The stored order, or one the buyer picks here; null until then.
  const [chosen, setShipping] = useState<ShippingChoice | null>(() => (
    stored?.shippingMethod ? storedChoiceOf(stored) : null
  ));
  // Until the order is confirmed: the last choice made for this car in this tab,
  // on the vehicle page or here (sessionStorage, so read on the client only: null
  // on the server), else the vehicle page's choice in the URL, else Hamburg / no
  // TÜV. Reopening from the dashboard, an e-mail or a notification (no choice in
  // the URL) used to fall back to Hamburg, and a reload to the URL's choice.
  const rememberedRaw = useSyncExternalStore(
    noopSubscribe,
    () => (vehicle.id ? rememberedChoiceRaw(vehicle.id) : null),
    () => null,
  );
  const remembered = useMemo(() => parseChoice(rememberedRaw), [rememberedRaw]);
  const shipping: ShippingChoice = chosen ?? remembered ?? initialChoice ?? DEFAULT_CHOICE;
  const [address, setAddress] = useState<DeliveryAddress>(stored?.address ?? EMPTY_DELIVERY_ADDRESS);
  const chooseShipping = (next: ShippingChoice) => {
    setShipping(next);
    if (!stored?.shippingMethod) rememberShippingChoice(vehicle.id, next);
  };
  const [savingOrder, startSave] = useTransition();
  const [now, setNow] = useState(() => new Date());
  // Deadlines and countdowns depend on the clock and the browser's time zone,
  // so they are rendered on the client only: false on the server and during
  // hydration, true right after (no hydration mismatch, no UTC day shown).
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);

  useEffect(() => {
    const i = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(i);
  }, []);

  // The buyer can change the order on another screen (the app). Reload when
  // this tab comes back into view, and when the stored order has changed while
  // the selection here was the stored order (no unsaved change), show the new
  // one: this page used to keep calling the old order "saved".
  const live = !!invoiceId && (!stored || stored.status === "pending");
  useEffect(() => {
    if (!live) return;
    let last = Date.now();
    const onShow = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < REFRESH_ON_SHOW_MS) return;
      last = Date.now();
      router.refresh();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [live, router]);
  const prevStored = useRef(stored);
  useEffect(() => {
    const prev = prevStored.current;
    prevStored.current = stored;
    if (prev === stored || !stored?.shippingMethod) return;
    if (!prev?.shippingMethod || matchesStored(prev, shipping, address)) {
      setShipping(storedChoiceOf(stored));
      setAddress(stored.address ?? EMPTY_DELIVERY_ADDRESS);
    }
    // Runs when the server sends a new stored order; the selection is read, not tracked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stored]);

  const locked = !!stored && stored.status !== "pending";
  const confirmed = !!confirmedAtIso;
  // Payment declared on a confirmed order: frozen for the buyer (045). An order
  // that was never confirmed can still be confirmed once (the database allows it).
  const frozen = !locked && confirmed && !!stored?.shippingMethod;
  // Paid, cancelled or frozen: show the order the database holds, not the
  // selection state (which could hold an unsaved change from before).
  const fixed = (locked || frozen) && !!stored?.shippingMethod;
  const view: ShippingChoice = fixed && stored ? storedChoiceOf(stored) : shipping;
  const viewAddress: DeliveryAddress = fixed ? (stored?.address ?? EMPTY_DELIVERY_ADDRESS) : address;
  const createdAt = useMemo(() => (createdAtIso ? new Date(createdAtIso) : new Date()), [createdAtIso]);
  const confirmDeadline = useMemo(
    () => new Date(createdAt.getTime() + CONFIRM_WINDOW_HOURS * 3600_000),
    [createdAt],
  );
  const payDeadline = useMemo(
    () => addWorkingDays(confirmedAtIso ? new Date(confirmedAtIso) : new Date(), PAYMENT_WORKING_DAYS),
    [confirmedAtIso],
  );
  const confirmExpired = hydrated && !confirmed && confirmDeadline.getTime() <= now.getTime();

  const formatDeadline = (d: Date) =>
    hydrated ? d.toLocaleDateString(locale, { weekday: "long", month: "long", day: "numeric", year: "numeric" }) : "\u00a0";
  const formatRemaining = (deadline: Date) => {
    if (!hydrated) return "\u00a0";
    const ms = deadline.getTime() - now.getTime();
    if (ms <= 0) return t("windowExpired");
    const totalHours = Math.floor(ms / 3600_000);
    const days = Math.floor(totalHours / 24);
    const hours = totalHours % 24;
    if (days > 0) return t("remainingDays", { days, hours });
    return t("remainingHours", { hours, minutes: Math.floor((ms % 3600_000) / 60_000) });
  };

  // Same pricing as the server (serverShippingEur = port of finalize_my_invoice).
  const isDoor = view.method.kind === "door";
  const priced = serverShippingEur(isDoor ? "door_to_door" : "standard", {
    lat: viewAddress.lat, lon: viewAddress.lon, country: viewAddress.country, city: viewAddress.city,
  });
  const vehicleEur = stored?.amountEur ?? hammerEur;
  const feeEur = stored?.feeEur ?? Math.round(vehicleEur * PLATFORM_FEE_PCT * 100) / 100;
  const methodEur = priced.eur;
  const distanceKm = priced.distanceKm;
  const tuvEur = view.tuv ? TUV_EUR : 0;
  const totalEur = Math.round((vehicleEur + feeEur + methodEur + tuvEur) * 100) / 100;

  // Does the selection on screen match what the database holds?
  const savedSelection = matchesStored(stored, shipping, address);

  const extras = shipping.tuv ? [{ name: "German Registration (TÜV)", price_eur: TUV_EUR }] : [];

  const saveOrder = () => {
    if (!invoiceId || locked || frozen) return;
    if (isDoor && (!address.line1.trim() || !address.city.trim() || !address.postalCode.trim() || !address.country.trim())) {
      toast.err(t("addressIncompleteTitle"), t("addressIncompleteBody"));
      return;
    }
    const oneLine = isDoor
      ? [address.line1, address.line2, [address.postalCode, address.city].filter(Boolean).join(" "), countryName(address.country)]
          .map((s) => s.trim()).filter(Boolean).join(", ")
      : null;
    startSave(async () => {
      const res = await finalizeInvoiceShippingAction({
        invoiceId,
        shippingMethod: isDoor ? "door_to_door" : "standard",
        shippingPort: shipping.method.kind === "port" ? shipping.method.port : null,
        shippingEur: methodEur,
        distanceKm,
        shippingAddress: oneLine,
        ...(isDoor ? {
          shippingLine1: address.line1,
          shippingLine2: address.line2,
          shippingCity: address.city,
          shippingPostalCode: address.postalCode,
          shippingCountry: address.country,
          shippingLatitude: address.lat,
          shippingLongitude: address.lon,
        } : {}),
        extras,
      });
      if (!res.ok) {
        toast.err(t("saveFailed"), res.error ?? t("tryAgain"));
        // Payment was declared elsewhere (the app, another tab): show the frozen order.
        if (res.code === "ORDER_LOCKED") router.refresh();
        return;
      }
      toast.ok(t("savedTitle"), t("savedBody"));
      router.refresh(); // reload the stored order (amounts as the database holds them)
    });
  };

  const pdfPath = invoiceId ? `/api/invoice/${invoiceId}/pdf` : null;
  const mailtoHref =
    invoiceNumber && sharePdfUrl
      ? `mailto:?subject=${encodeURIComponent(t("shareSubject", { number: invoiceNumber }))}` +
        `&body=${encodeURIComponent(t("shareBody", { number: invoiceNumber, url: sharePdfUrl }))}`
      : null;

  const shippingLine = isDoor
    ? ts("doorLine", { km: distanceKm ?? 0 })
    : describeMethod(view.method, ts);
  const viewAddressLine = isDoor
    ? [viewAddress.line1, viewAddress.line2, [viewAddress.postalCode, viewAddress.city].filter(Boolean).join(" "),
       viewAddress.country ? regionName(viewAddress.country, locale) : ""]
        .map((s) => s.trim()).filter(Boolean).join(", ")
    : "";

  return (
    <div className="space-y-6">
      {/* STEP 1 — confirm intent to pay within 36 hours */}
      {!confirmed && !locked && (
        <section className={`rounded-2xl border p-6 ${confirmExpired ? "border-error-200 bg-error-50" : "border-warning-200 bg-warning-50/70"}`}>
          <div className="flex items-start gap-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white ring-1 ring-warning-200">
              <Clock className={`size-5 ${confirmExpired ? "text-error-600" : "text-warning-700"}`} />
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-xs font-bold uppercase tracking-wide ${confirmExpired ? "text-error-700" : "text-warning-700"}`}>
                {confirmExpired ? t("confirmExpiredTitle") : t("confirmWithin", { hours: CONFIRM_WINDOW_HOURS })}
              </p>
              {confirmExpired ? (
                <p className="mt-1 text-sm font-medium text-error-700">{t("confirmExpiredBody")}</p>
              ) : (
                <>
                  <p className="mt-1 text-lg font-extrabold text-grey-900">{formatDeadline(confirmDeadline)}</p>
                  <p className="mt-1 text-sm font-semibold text-warning-700">{formatRemaining(confirmDeadline)}</p>
                  <p className="mt-2 text-sm text-grey-700">{t("confirmBody", { days: PAYMENT_WORKING_DAYS })}</p>
                  {/* Declaring payment freezes the order (045): confirm it first. */}
                  {invoiceId && <PaymentProofDialog invoiceId={invoiceId} orderKey={orderKey} disabled={!savedSelection} />}
                  {invoiceId && !savedSelection && (
                    <p className="mt-2 text-xs font-semibold text-warning-700">{t("confirmOrderFirst")}</p>
                  )}
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {/* STEP 2 — confirmed: complete wire transfer within 5 working days */}
      {confirmed && !locked && (
        <section className="rounded-2xl border border-success-200 bg-success-50/70 p-6">
          <div className="flex items-start gap-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white ring-1 ring-success-200">
              <CheckCircle2 className="size-5 text-success-700" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase tracking-wide text-success-700">
                {t("confirmedTitle", { days: PAYMENT_WORKING_DAYS })}
              </p>
              <p className="mt-1 text-lg font-extrabold text-grey-900">{formatDeadline(payDeadline)}</p>
              <p className="mt-1 text-sm font-semibold text-success-700">{formatRemaining(payDeadline)}</p>
              <p className="mt-2 text-xs text-grey-600">{t("lateNote")}</p>
            </div>
          </div>
        </section>
      )}

      {/* Paid — nothing left to do */}
      {stored?.status === "paid" && (
        <section className="rounded-2xl border border-success-200 bg-success-50/70 p-6">
          <div className="flex items-start gap-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white ring-1 ring-success-200">
              <CheckCircle2 className="size-5 text-success-700" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase tracking-wide text-success-700">{t("paidTitle")}</p>
              <p className="mt-1 text-sm text-grey-700">{t(delivered ? "paidBodyDelivered" : "paidBody")}</p>
            </div>
          </div>
        </section>
      )}

      {/* Shipping selector — drives the invoice total below */}
      {!locked && !frozen && (
        <ShippingOptions
          vehicleId="won-invoice"
          vehiclePriceEur={vehicleEur}
          value={shipping}
          onChange={chooseShipping}
          hideTotal
          hideSaveQuote
        />
      )}

      {/* Payment declared: the order can no longer be changed here (045). */}
      {frozen && (
        <section className="rounded-2xl border border-grey-200 bg-white p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-grey-50 text-grey-600 ring-1 ring-grey-200">
              <Lock className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-bold text-grey-900">{t("lockedTitle")}</h3>
              <p className="mt-1 text-sm text-grey-700">{t("lockedBody")}</p>
              {viewAddressLine && (
                <p className="mt-2 flex items-start gap-1.5 text-sm font-medium text-grey-800">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-brand-600" />
                  <span>{viewAddressLine}</span>
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Door-to-door delivery address → distance-based pricing */}
      {isDoor && !locked && !frozen && (
        <section className="rounded-2xl border border-brand-100 bg-brand-50/40 p-5">
          <div className="flex items-center gap-2">
            <MapPin className="size-4 text-brand-600" />
            <h3 className="text-sm font-bold text-grey-900">{t("deliveryAddress")}</h3>
          </div>
          <p className="mt-1 text-xs text-grey-600">{t("deliveryAddressHint")}</p>
          <AddressAutocomplete value={address} onChange={setAddress} />
          <p className="mt-3 text-sm text-grey-700">
            {t("distanceLine", {
              km: distanceKm ?? 0,
              how: address.lat != null && address.lon != null ? t("located") : t("estimated"),
            })}
            {" "}
            {t("doorPriceLine", {
              base: format(PORT_FLAT_EUR),
              extra: format(methodEur - PORT_FLAT_EUR),
              total: format(methodEur),
            })}
          </p>
        </section>
      )}

      {/* Invoice */}
      <section className="rounded-2xl border border-grey-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="grid size-9 place-items-center rounded-lg bg-brand-50 text-brand-700 ring-1 ring-brand-100">
              <Receipt className="size-4" />
            </span>
            <div>
              <h2 className="text-lg font-bold text-grey-900">{t("title")}</h2>
              {invoiceNumber && <p className="font-mono text-xs text-grey-500">{invoiceNumber}</p>}
            </div>
          </div>
          <CurrencyPills />
        </div>

        <dl className="mt-5 space-y-1.5 text-sm">
          <Row label={t("vehicle")} value={`${vehicle.year} ${vehicle.make} ${vehicle.model}${vehicle.trim ? ` ${vehicle.trim}` : ""}`} strong />
          <Row label={t("vin")} value={vehicle.vin || "—"} sub />
          <Row label={t("location")} value={`${vehicle.city}, ${regionName(vehicle.country === "UAE" ? "AE" : vehicle.country, locale)}`} sub />
        </dl>

        <div className="mt-5 space-y-2.5 border-t border-grey-100 pt-5">
          <LineItem label={tPurchase("vehiclePrice")} value={format(vehicleEur)} />
          <LineItem label={t("platformFee")} value={format(feeEur)} />
          <LineItem label={shippingLine} value={format(methodEur)} sub={t("selectedDelivery")} />
          {view.tuv && (
            <LineItem label={ts("tuvTitle")} value={format(tuvEur)} sub={t("addOnService")} />
          )}
        </div>

        <div className="mt-5 flex items-baseline justify-between border-t border-grey-200 pt-5">
          <span className="text-xs font-bold uppercase tracking-wide text-grey-500">{t("totalDue")}</span>
          <span className="text-3xl font-extrabold tabular-nums text-brand-700">{format(totalEur)}</span>
        </div>

        {/* Confirm the shipping + extras selection onto the invoice (durable). */}
        {invoiceId && !locked && !frozen && (
          <>
            <button
              onClick={saveOrder}
              disabled={savingOrder || savedSelection}
              className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {savedSelection && !savingOrder ? <CheckCircle2 className="size-4" /> : null}
              {savingOrder ? t("saving") : savedSelection ? t("saved") : stored?.shippingMethod ? t("update") : t("confirmOrder")}
            </button>
            {!savedSelection && stored?.shippingMethod && (
              <p className="mt-2 text-center text-xs text-grey-500">{t("unsavedNote")}</p>
            )}
          </>
        )}

        <CustomsDisclaimer className="mt-5" />

        {pdfPath && (
          <div className="mt-4 flex flex-wrap gap-3">
            <a
              href={pdfPath}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700"
            >
              <Eye className="size-4" />
              {t("viewPdf")}
            </a>
            <a
              href={`${pdfPath}?download=1`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-grey-200 px-4 text-sm font-semibold text-grey-800 hover:bg-grey-50"
            >
              <Download className="size-4" />
              {t("downloadPdf")}
            </a>
            {mailtoHref && (
              <a
                href={mailtoHref}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-grey-200 px-4 text-sm font-semibold text-grey-800 hover:bg-grey-50"
              >
                <Mail className="size-4" />
                {t("shareEmail")}
              </a>
            )}
          </div>
        )}
      </section>

      {/* Payment instructions — not once the invoice is paid or cancelled. */}
      {!locked && (
      <section className="rounded-2xl border border-grey-200 bg-white p-6 shadow-sm">
        <h2 className="flex items-center gap-2 text-lg font-bold text-grey-900">
          <Building2 className="size-5 text-brand-600" />
          {t("paymentTitle")}
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-grey-700">
          {t("paymentBody", { days: PAYMENT_WORKING_DAYS })}
        </p>

        <div className="mt-4 rounded-lg bg-grey-50 px-4 py-3 ring-1 ring-grey-200">
          <p className="text-sm text-grey-600">
            {userEmail ? t("bankDetailsTo", { email: userEmail }) : t("bankDetails")}
          </p>
        </div>
      </section>
      )}
    </div>
  );
}

function Row({ label, value, strong, sub }: { label: string; value: string; strong?: boolean; sub?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className={sub ? "text-grey-500" : "text-grey-600"}>{label}</dt>
      <dd className={`text-end ${strong ? "font-semibold text-grey-900" : sub ? "text-grey-500" : "text-grey-700"}`}>
        {value}
      </dd>
    </div>
  );
}

function LineItem({ label, sub, value }: { label: string; sub?: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-grey-800">{label}</p>
        {sub && <p className="text-[11px] text-grey-500">{sub}</p>}
      </div>
      <p className="text-sm font-bold tabular-nums text-grey-900">{value}</p>
    </div>
  );
}
