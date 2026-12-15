"use client";

// Shipping/delivery selector, shared by the vehicle page (estimate) and the
// order page (the buyer's actual choice). Prices are the server's: standard
// port shipping €4,500 to any listed port, door-to-door €4,500 + €3.50/km from
// Hamburg (priced from the address on the order page), TÜV +€3,570 — see
// src/lib/shipping.ts. The port list and transit days come from shipping_rates.

import { useEffect, useMemo, useState, useTransition } from "react";
import { Check, Ship, Home, FileText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CurrencyPills } from "@/components/buyer/CurrencyPills";
import { CustomsDisclaimer } from "@/components/shared/CustomsDisclaimer";
import { toast } from "@/components/ui/toast";
import { createClient } from "@/lib/supabase/client";
import { useCurrency } from "@/lib/currency";
import { useLocale, useTranslations } from "@/i18n/provider";
import { cn, regionName } from "@/lib/utils";
import { PLATFORM_FEE_PCT } from "@/lib/distance";
import {
  getShippingRates, portRoutes, getShippingPriceEur, describeShipping,
  DOOR_PER_KM_EUR, PORT_FLAT_EUR, TUV_EUR, FALLBACK_RATES,
  type ShippingChoice, type ShippingRate, portLabel } from "@/lib/shipping";

export type { ShippingChoice };

/** The per-km rate is a EUR pricing rule, shown in EUR with cents ("€3.50", "3,50 €"). */
function perKmLabel(locale: string): string {
  return new Intl.NumberFormat(locale === "en" ? "en-GB" : locale, {
    style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(DOOR_PER_KM_EUR);
}

// The buyer's choice for a car, kept for this tab: set on the vehicle page so
// BuyPanel can carry it to the order page (B-33), and by the order page while
// the order is not confirmed, so the order reopens with it from the dashboard,
// an e-mail or a notification. The order page's own selector passes
// vehicleId "won-invoice" and remembers through WonInvoice instead.
const choiceKey = (vehicleId: string) => `xpc:ship:${vehicleId}`;
export function rememberShippingChoice(vehicleId: string | undefined, choice: ShippingChoice) {
  if (!vehicleId || vehicleId === "won-invoice") return;
  try { window.sessionStorage.setItem(choiceKey(vehicleId), JSON.stringify(choice)); } catch { /* private mode */ }
}

/** The stored JSON of the choice remembered for this vehicle in this tab (a
 *  string, so it can be a useSyncExternalStore snapshot). */
export function rememberedChoiceRaw(vehicleId: string): string | null {
  try { return window.sessionStorage.getItem(choiceKey(vehicleId)); } catch { return null; }
}

/** A remembered choice, if it is a valid one. */
export function parseChoice(raw: string | null): ShippingChoice | null {
  if (!raw) return null;
  try {
    const c = JSON.parse(raw) as ShippingChoice;
    const tuv = c?.tuv === true;
    if (c?.method?.kind === "door") return { method: { kind: "door" }, tuv };
    if (c?.method?.kind === "port" && typeof c.method.port === "string" && c.method.port.trim()) {
      return { method: { kind: "port", port: c.method.port.slice(0, 40) }, tuv };
    }
    return null;
  } catch {
    return null;
  }
}

/** The choice remembered for this vehicle in this tab, if it is a valid one. */
export function rememberedChoice(vehicleId: string): ShippingChoice | null {
  return parseChoice(rememberedChoiceRaw(vehicleId));
}

/** Query string for the order page from the choice remembered for this vehicle ("" if none). */
export function rememberedChoiceQuery(vehicleId: string): string {
  const c = rememberedChoice(vehicleId);
  if (!c) return "";
  const q = new URLSearchParams();
  if (c.method.kind === "door") q.set("ship", "door");
  else { q.set("ship", "port"); q.set("port", c.method.port); }
  if (c.tuv) q.set("tuv", "1");
  return `?${q.toString()}`;
}

export function ShippingOptions({
  vehicleId,
  vehiclePriceEur,
  value,
  onChange,
  hideTotal,
  hideSaveQuote,
}: {
  vehicleId: string;
  vehiclePriceEur: number | null;
  value?: ShippingChoice;
  onChange?: (next: ShippingChoice) => void;
  hideTotal?: boolean;
  hideSaveQuote?: boolean;
}) {
  const t = useTranslations("shipping");
  const locale = useLocale();
  const { format } = useCurrency();
  const [rates, setRates] = useState<ShippingRate[]>(FALLBACK_RATES);
  const [internal, setInternal] = useState<ShippingChoice>({ method: { kind: "port", port: "Hamburg" }, tuv: false });
  const choice = value ?? internal;
  const setChoice = (next: ShippingChoice) => {
    if (onChange) onChange(next); else setInternal(next);
    rememberShippingChoice(vehicleId, next);
  };
  const setMethod = (method: ShippingChoice["method"]) => setChoice({ ...choice, method });
  const toggleTuv = () => setChoice({ ...choice, tuv: !choice.tuv });
  const [saving, startSave] = useTransition();

  // Port list (cached 1h) — the seed is shown while loading / offline.
  useEffect(() => { let on = true; getShippingRates().then((r) => { if (on) setRates(r); }); return () => { on = false; }; }, []);

  const roro = useMemo(() => portRoutes(rates), [rates]);
  const PER_KM_LABEL = perKmLabel(locale);
  const isDoor = choice.method.kind === "door";
  const shippingEur = getShippingPriceEur(choice);
  // The invoice adds the 2.9% platform fee (finalize_my_invoice), so the
  // estimate does too (it used to stop at vehicle + shipping).
  const feeEur = Math.round((vehiclePriceEur ?? 0) * PLATFORM_FEE_PCT * 100) / 100;
  const total = (vehiclePriceEur ?? 0) + feeEur + shippingEur;

  const saveQuote = () => {
    if (choice.method.kind !== "port") return;
    const port = choice.method.port;
    const route = roro.find((p) => p.destination_port === port);
    if (!route) return;
    startSave(async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { toast.err(t("quoteSignIn")); return; }
      const { error } = await supabase.from("shipping_quotes").insert({
        vehicle_id: vehicleId,
        buyer_id:   user.id,
        destination: route.destination_port,
        cost_eur:    PORT_FLAT_EUR,
        transit_days: route.transit_days_min,
        carrier:     `RoRo · ${route.destination_port}`,
      });
      if (error) { toast.err(t("quoteFailed"), error.message); return; }
      toast.ok(t("quoteSaved"), `${portLabel(route.destination_port ?? "", t)} · ${format(PORT_FLAT_EUR)}`);
    });
  };

  return (
    <section className="rounded-2xl border border-grey-200 bg-white p-6 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-lg bg-brand-50 text-brand-700 ring-1 ring-brand-100">
            <Ship className="size-4" />
          </span>
          <h2 className="text-lg font-bold text-grey-900">{t("title")}</h2>
        </div>
        <CurrencyPills />
      </div>
      <p className="mt-2 text-xs text-grey-500">{t("subtitle")}</p>

      <p className="mt-4 text-[11px] font-bold uppercase tracking-wide text-grey-500">{t("deliveryMethod")}</p>
      <div className="mt-2 space-y-3">
        <div className={cn("rounded-lg border bg-grey-50/50 p-3", choice.method.kind === "port" ? "border-brand-300" : "border-grey-200")}>
          <div className="flex items-center gap-2 px-1 pb-2 text-[11px] font-bold uppercase tracking-wide text-grey-500">
            <Ship className="size-3.5" />
            {t("portGroup")}
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {roro.map((p) => {
              const active = choice.method.kind === "port" && choice.method.port === p.destination_port;
              const country = PORT_COUNTRY[p.destination_port ?? ""];
              return (
                <button
                  key={p.route_key}
                  type="button"
                  onClick={() => setMethod({ kind: "port", port: p.destination_port! })}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-lg border bg-white px-3 py-2.5 text-start transition-colors",
                    active ? "border-brand-500 ring-1 ring-brand-200" : "border-grey-200 hover:border-grey-300",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Radio active={active} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-grey-900">
                        {portLabel(p.destination_port ?? "", t)}{country ? `, ${regionName(country, locale)}` : ""}
                      </p>
                      <p className="text-[11px] text-grey-500">
                        {t("transitDays", { min: p.transit_days_min ?? "", max: p.transit_days_max ?? "" })}
                      </p>
                    </div>
                  </div>
                  <p className="shrink-0 text-sm font-bold tabular-nums text-grey-900">{format(PORT_FLAT_EUR)}</p>
                </button>
              );
            })}
          </div>
        </div>

        <OptionRow
          active={isDoor}
          onClick={() => setMethod({ kind: "door" })}
          icon={<Home className="size-4" />}
          title={t("doorTitle")}
          subtitle={t("doorSubtitle")}
          priceLabel={t("doorPrice", { base: format(PORT_FLAT_EUR), perKm: PER_KM_LABEL })}
        />
      </div>

      <p className="mt-5 text-[11px] font-bold uppercase tracking-wide text-grey-500">{t("addOn")}</p>
      {/* TÜV is an additive checkbox — combinable with either delivery method. */}
      <button
        type="button"
        onClick={toggleTuv}
        className={cn(
          "mt-2 flex w-full items-center gap-3 rounded-lg border bg-white px-4 py-3 text-start transition-colors",
          choice.tuv ? "border-brand-500 ring-1 ring-brand-200 bg-brand-50/40" : "border-grey-200 hover:border-grey-300",
        )}
      >
        <span className={cn(
          "grid size-5 shrink-0 place-items-center rounded border-2",
          choice.tuv ? "border-brand-600 bg-brand-600 text-white" : "border-grey-300",
        )}>
          {choice.tuv && <Check className="size-3.5" />}
        </span>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700 ring-1 ring-brand-100">
          <FileText className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-grey-900">{t("tuvTitle")}</span>
          <span className="block text-[11px] text-grey-500">{t("tuvSubtitle")}</span>
        </span>
        <span className="shrink-0 text-sm font-bold text-brand-700">+ {format(TUV_EUR)}</span>
      </button>

      <CustomsDisclaimer className="mt-4" />

      {!hideTotal && (
        <div className="mt-5 rounded-xl border border-brand-100 bg-brand-50/60 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-wide text-brand-700">{t("totalEstimate")}</p>
            <p className="text-2xl font-extrabold tabular-nums text-brand-700">
              {isDoor ? t("fromAmount", { amount: format(total) }) : format(total)}
            </p>
          </div>
          <p className="mt-1 text-xs text-grey-600">
            {t("estimateLine", {
              vehicle: format(vehiclePriceEur ?? 0),
              fee: format(feeEur),
              shipping: format(shippingEur),
              method: describeShipping(choice, t),
            })}
          </p>
          {isDoor && <p className="mt-1 text-xs text-grey-600">{t("doorEstimateNote", { perKm: PER_KM_LABEL })}</p>}
          {!hideSaveQuote && choice.method.kind === "port" && (
            <div className="mt-3 flex justify-end">
              <Button onClick={saveQuote} disabled={saving} variant="ghost" size="sm" className="h-7 text-[11px] font-semibold text-brand-700 hover:underline">
                {saving ? t("saving") : t("saveQuote")}
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// Destination port → ISO 3166-1 country (name localized with Intl.DisplayNames).
const PORT_COUNTRY: Record<string, string> = {
  Hamburg: "DE", Rotterdam: "NL", Bremerhaven: "DE",
  Antwerp: "BE", Genoa: "IT", Barcelona: "ES",
};

function OptionRow({ active, onClick, icon, title, subtitle, priceLabel }: {
  active: boolean; onClick: () => void; icon: React.ReactNode; title: string; subtitle: string; priceLabel: string;
}) {
  return (
    <button type="button" onClick={onClick} className={cn(
      "flex w-full flex-wrap items-center gap-3 rounded-lg border bg-white px-4 py-3 text-start transition-colors",
      active ? "border-brand-500 ring-1 ring-brand-200 bg-brand-50/40" : "border-grey-200 hover:border-grey-300",
    )}>
      <Radio active={active} />
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg text-brand-700", active ? "bg-brand-600 text-white" : "bg-brand-50 ring-1 ring-brand-100")}>
        {icon}
      </span>
      {/* Text keeps at least 10rem; on narrow screens the price wraps under it. */}
      <span className="min-w-0 flex-1 basis-40">
        <span className="block text-sm font-semibold text-grey-900">{title}</span>
        <span className="block text-[11px] text-grey-500">{subtitle}</span>
      </span>
      <span className="ms-auto shrink-0 text-end text-sm font-bold text-brand-700">{priceLabel}</span>
    </button>
  );
}

function Radio({ active }: { active: boolean }) {
  return (
    <span className={cn("grid size-4 shrink-0 place-items-center rounded-full border-2", active ? "border-brand-600" : "border-grey-300")}>
      {active && <span className="size-2 rounded-full bg-brand-600" />}
    </span>
  );
}
