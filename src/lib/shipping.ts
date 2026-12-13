"use client";

// Shipping options shown to buyers.
//
// What a buyer PAYS is fixed by the server: finalize_my_invoice() (migration
// 032) prices every invoice, mirrored by serverShippingEur()/serverPriceExtras()
// in src/lib/distance.ts —
//   standard port shipping ... €4,500 flat to any listed EU port
//   door-to-door ............. €4,500 + €3.50/km from Hamburg port
//   German registration (TÜV)  +€3,570
// So every price shown here comes from those constants, never from the
// admin-editable `shipping_rates` table: that table only supplies the port list
// and transit days (with a seeded fallback when it's empty or unreachable).
// There is no warehouse-pickup option: the server has no such method, so a
// "free pickup" choice was invoiced as €4,500 standard shipping.

import { createClient } from "@/lib/supabase/client";
import { DOOR_PER_KM_EUR, PORT_FLAT_EUR, TUV_EUR } from "@/lib/distance";

export { DOOR_PER_KM_EUR, PORT_FLAT_EUR, TUV_EUR };

export interface ShippingRate {
  id: string;
  route_key: string;
  origin_port: string | null;
  destination_port: string | null;
  method: string; // roro | container | door_to_door | warehouse | service
  base_price_eur: number;
  rate_pct: number | null;
  transit_days_min: number | null;
  transit_days_max: number | null;
  active: boolean;
  notes: string | null;
  sort_order: number;
}

// Port list + transit days (mirrors the migration 004 seed). Used until the
// live table answers.
export const FALLBACK_RATES: ShippingRate[] = [
  r("roro_hamburg", "Hamburg", 28, 35, 10),
  r("roro_rotterdam", "Rotterdam", 25, 30, 11),
  r("roro_bremerhaven", "Bremerhaven", 28, 35, 12),
  r("roro_antwerp", "Antwerp", 25, 32, 13),
  r("roro_genoa", "Genoa", 20, 25, 14),
  r("roro_barcelona", "Barcelona", 22, 28, 15),
];

function r(route_key: string, dest: string, dmin: number, dmax: number, sort: number): ShippingRate {
  return {
    id: route_key, route_key, origin_port: "Dubai (Jebel Ali)", destination_port: dest,
    method: "roro", base_price_eur: PORT_FLAT_EUR, rate_pct: null, transit_days_min: dmin, transit_days_max: dmax,
    active: true, notes: "Roll-on/Roll-off", sort_order: sort,
  };
}

let cache: { at: number; rates: ShippingRate[] } | null = null;
const TTL_MS = 60 * 60 * 1000; // 1 hour

export async function getShippingRates(): Promise<ShippingRate[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.rates;
  try {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("shipping_rates")
      .select("*")
      .eq("active", true)
      .order("sort_order", { ascending: true });
    if (error || !data || data.length === 0) throw new Error("no rates");
    cache = { at: Date.now(), rates: data as ShippingRate[] };
    return cache.rates;
  } catch {
    cache = { at: Date.now(), rates: FALLBACK_RATES };
    return FALLBACK_RATES;
  }
}

/** Active RoRo destination ports, in display order. */
export const portRoutes = (rates: ShippingRate[]) =>
  rates.filter((x) => x.method === "roro" && x.active).sort((a, b) => a.sort_order - b.sort_order);

// The delivery METHOD is one choice (port or door); German registration (TÜV)
// is an add-on combinable with either.
export type ShippingMethod =
  | { kind: "port"; port: string }       // destination_port of a roro route
  | { kind: "door" };

export interface ShippingChoice {
  method: ShippingMethod;
  tuv: boolean;
}

/** Minimum price of the chosen method: door-to-door adds €3.50/km on top. */
export function getMethodPriceEur(method: ShippingMethod): number {
  switch (method.kind) {
    case "port": return PORT_FLAT_EUR;
    case "door": return PORT_FLAT_EUR;
  }
}

export function getShippingPriceEur(choice: ShippingChoice): number {
  return getMethodPriceEur(choice.method) + (choice.tuv ? TUV_EUR : 0);
}

type TFn = (key: string, values?: Record<string, string | number>) => string;

/** A port's name in the UI language ("Antwerp" → "Antwerpen"); the stored English name for any other port. */
export function portLabel(port: string, t: TFn): string {
  const key = `port_${port.trim().toLowerCase().replace(/[^a-z]+/g, "_")}`;
  const s = t(key);
  return s === key || s.endsWith(`.${key}`) ? port : s;
}

/** Label for the chosen method, translated with the `shipping` namespace. */
export function describeMethod(method: ShippingMethod, t: TFn): string {
  switch (method.kind) {
    case "port": return t("methodPort", { port: portLabel(method.port, t) });
    case "door": return t("methodDoor");
  }
}

export function describeShipping(choice: ShippingChoice, t: TFn): string {
  const base = describeMethod(choice.method, t);
  return choice.tuv ? t("withTuv", { base }) : base;
}
