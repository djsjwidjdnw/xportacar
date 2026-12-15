// The order a buyer declares payment for: method, port, TÜV, delivery address and
// total, as one string. Declaring payment freezes the order (migration 045), and
// the buyer can have it open on two screens (the app and a browser tab), so the
// declare step compares the key of the order the screen was showing with the
// stored one and refuses when they differ (ORDER_CHANGED). The buyer app has the
// same function (src/lib/orderKey.ts); both read the same invoice columns.

export interface OrderKeyRow {
  shipping_method: string | null;
  shipping_port?: string | null;
  extras?: unknown;
  total_eur: number | string | null;
  shipping_line1?: string | null;
  shipping_line2?: string | null;
  shipping_city?: string | null;
  shipping_postal_code?: string | null;
  shipping_country?: string | null;
}

/** Columns orderKey() reads, for .select(). */
export const ORDER_KEY_COLUMNS =
  "shipping_method, shipping_port, extras, total_eur, shipping_line1, shipping_line2, shipping_city, shipping_postal_code, shipping_country";

export function orderKey(r: OrderKeyRow): string {
  const door = r.shipping_method === "door_to_door";
  const tuv = Array.isArray(r.extras) &&
    r.extras.some((e) => /t[üu]v|german registration/i.test(String((e as { name?: unknown } | null)?.name ?? "")));
  const address = door
    ? [r.shipping_line1, r.shipping_line2, r.shipping_city, r.shipping_postal_code, r.shipping_country]
        .map((s) => (s ?? "").trim().toLowerCase()).join("/")
    : "";
  return [
    r.shipping_method ?? "",
    door ? "" : (r.shipping_port ?? "").trim().toLowerCase(),
    tuv ? "tuv" : "",
    address,
    Number(r.total_eur ?? 0).toFixed(2),
  ].join("|");
}
