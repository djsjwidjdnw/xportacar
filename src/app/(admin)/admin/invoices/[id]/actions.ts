"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPaymentVerifiedEmail } from "@/lib/email";
import { getTranslations } from "@/i18n/server";

// --------------------------------------------------------------------
// Change an order after the buyer declared payment (migration 046). The buyer
// can no longer change it (045); an admin can, on a pending invoice. The
// database prices it with the buyer's own pricing (price_order()): the preview
// returns the stored order and the new one with both totals, and saving writes
// exactly what was previewed (the key of the stored order and the new total
// must still match, else ORDER_CHANGED). Only the admin's choices are sent,
// never an amount. Runs with the admin's own session: admin_change_order()
// checks is_admin(auth.uid()) itself, and so do these actions.
// --------------------------------------------------------------------

export interface OrderChangeRequest {
  invoiceId: string;
  method: "standard" | "door_to_door";
  /** RoRo destination for standard shipping (the database checks it, Hamburg otherwise). */
  port: string | null;
  tuv: boolean;
  /** Door-to-door delivery address; ignored for standard shipping. */
  address: {
    line1: string; line2: string; city: string; postalCode: string;
    country: string; // ISO 3166-1 alpha-2
    lat: number | null; lon: number | null;
  } | null;
}

/** One side of the comparison: the stored order or the new one. */
export interface OrderSide {
  method: "standard" | "door_to_door" | null;
  port: string | null;
  distanceKm: number | null;
  address: string | null;
  tuv: boolean;
  shippingEur: number;
  extrasEur: number;
  feeEur: number;
  totalEur: number;
}

type Fail = { ok: false; error: string; code?: string };
export type OrderPreviewResult = { ok: true; key: string; changed: boolean; before: OrderSide; after: OrderSide } | Fail;
export type OrderSaveResult = { ok: true; saved: boolean; totalEur: number } | Fail;

const ORDER_CODES = ["ADMIN_REQUIRED", "INVOICE_NOT_FOUND", "INVOICE_NOT_PENDING", "ORDER_CHANGED"] as const;

async function adminSession() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!me || !["admin", "superadmin"].includes((me as { role: string }).role)) return null;
  return supabase;
}

const finiteOrNull = (v: number | null | undefined) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

function orderArgs(r: OrderChangeRequest) {
  const door = r.method === "door_to_door";
  const a = door ? r.address : null;
  return {
    p_invoice_id: r.invoiceId,
    p_shipping_method: door ? "door_to_door" : "standard",
    p_line1: a?.line1?.trim() || null,
    p_line2: a?.line2?.trim() || null,
    p_city: a?.city?.trim() || null,
    p_postal_code: a?.postalCode?.trim() || null,
    p_country: a?.country?.trim()?.toUpperCase() || null,
    p_latitude: finiteOrNull(a?.lat),
    p_longitude: finiteOrNull(a?.lon),
    // Names only: the database sets the price.
    p_extras: r.tuv ? [{ name: "German Registration (TÜV)" }] : [],
    p_port: door ? null : r.port?.trim() || null,
  };
}

function orderSide(j: Record<string, unknown> | null | undefined): OrderSide {
  const extras = Array.isArray(j?.extras) ? (j.extras as { name?: unknown }[]) : [];
  const num = (v: unknown) => (v == null ? 0 : Number(v));
  return {
    method: j?.shipping_method === "door_to_door" ? "door_to_door" : j?.shipping_method === "standard" ? "standard" : null,
    port: typeof j?.shipping_port === "string" ? j.shipping_port : null,
    distanceKm: j?.shipping_distance_km == null ? null : Number(j.shipping_distance_km),
    address: typeof j?.shipping_address === "string" ? j.shipping_address : null,
    tuv: extras.some((e) => /t[üu]v|german registration/i.test(String(e?.name ?? ""))),
    shippingEur: num(j?.shipping_eur),
    extrasEur: num(j?.extras_eur),
    feeEur: num(j?.platform_fee_eur),
    totalEur: num(j?.total_eur),
  };
}

async function orderFail(message: string | undefined): Promise<Fail> {
  const t = await getTranslations("admin");
  const code = ORDER_CODES.find((c) => (message ?? "").includes(c));
  return { ok: false, code, error: code ? t(`changeOrder.err_${code}`) : t("changeOrder.errFailed") };
}

async function checkAddress(r: OrderChangeRequest): Promise<Fail | null> {
  if (r.method !== "door_to_door") return null;
  const a = r.address;
  if (a && a.line1.trim() && a.city.trim() && a.postalCode.trim() && a.country.trim()) return null;
  const t = await getTranslations("admin");
  return { ok: false, error: t("changeOrder.errAddress"), code: "ADDRESS_INCOMPLETE" };
}

/** Price the requested order: the stored order and the new one, with totals. Writes nothing. */
export async function previewOrderChangeAction(r: OrderChangeRequest): Promise<OrderPreviewResult> {
  const supabase = await adminSession();
  if (!supabase) return orderFail("ADMIN_REQUIRED");
  const bad = await checkAddress(r);
  if (bad) return bad;
  const { data, error } = await supabase.rpc("admin_change_order", { ...orderArgs(r), p_save: false });
  if (error) return orderFail(error.message);
  const j = data as { key: string; changed: boolean; before: Record<string, unknown>; after: Record<string, unknown> };
  return { ok: true, key: j.key, changed: !!j.changed, before: orderSide(j.before), after: orderSide(j.after) };
}

/** Save exactly the previewed change (refused with ORDER_CHANGED if anything moved since). */
export async function saveOrderChangeAction(
  r: OrderChangeRequest & { expectedKey: string; expectedTotal: number },
): Promise<OrderSaveResult> {
  const supabase = await adminSession();
  if (!supabase) return orderFail("ADMIN_REQUIRED");
  const bad = await checkAddress(r);
  if (bad) return bad;
  const { data, error } = await supabase.rpc("admin_change_order", {
    ...orderArgs(r),
    p_save: true,
    p_expected_key: r.expectedKey,
    p_expected_total: r.expectedTotal,
  });
  if (error) return orderFail(error.message);
  const j = data as { saved: boolean; after: Record<string, unknown> };

  const { data: inv } = await supabase.from("invoices").select("auction_id").eq("id", r.invoiceId).maybeSingle();
  const auctionId = (inv as { auction_id?: string } | null)?.auction_id;
  revalidatePath(`/admin/invoices/${r.invoiceId}`);
  revalidatePath("/admin/invoices");
  revalidatePath("/admin/finance");
  revalidatePath("/dashboard");
  if (auctionId) revalidatePath(`/auction/${auctionId}/won`);
  return { ok: true, saved: !!j.saved, totalEur: orderSide(j.after).totalEur };
}

// Admin marks the money as actually received (distinct from the buyer's
// payment_confirmed_at, which only says "I have paid"). This is what makes the
// invoice PAID everywhere: status 'paid' + paid_at drive the buyer dashboard,
// the buyer app's purchases, finance revenue and the PDF's STATUS line, and
// finalize_my_invoice() refuses changes once the invoice is no longer pending.
// (Before this, only payment_verified_at was stamped and every invoice stayed
// 'pending' forever — wire transfers never counted as paid.)
export async function verifyPaymentAction(formData: FormData) {
  const invoiceId = String(formData.get("invoiceId") ?? "");
  if (!invoiceId) return;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!me || !["admin", "superadmin"].includes((me as { role: string }).role)) return;

  const admin = createAdminClient();
  const now = new Date().toISOString();
  // Only a pending invoice can be verified (never resurrect a cancelled one);
  // a second click is a no-op, so the buyer gets one email. Since an admin can
  // change the order (046), only at the total the admin was looking at: if it
  // changed meanwhile, nothing is verified and the page shows the new total.
  const rawTotal = formData.get("expectedTotal");
  const expectedTotal = typeof rawTotal === "string" && rawTotal.trim() !== "" ? Number(rawTotal) : NaN;
  let q = admin
    .from("invoices")
    .update({ payment_verified_at: now, status: "paid", paid_at: now })
    .eq("id", invoiceId)
    .eq("status", "pending");
  if (Number.isFinite(expectedTotal)) q = q.eq("total_eur", expectedTotal);
  const { data: verified } = await q.select("id");
  if (!verified || verified.length === 0) {
    revalidatePath(`/admin/invoices/${invoiceId}`);
    return;
  }

  // Email the buyer that their payment is verified (best-effort, localized).
  try {
    const { data: inv } = await admin
      .from("invoices")
      .select("buyer_id, auction_id, invoice_number, total_eur")
      .eq("id", invoiceId)
      .single();
    const i = inv as { buyer_id?: string; auction_id?: string; invoice_number?: string; total_eur?: number } | null;
    if (i?.buyer_id) {
      const { data: buyer } = await admin
        .from("profiles").select("email, full_name, language").eq("id", i.buyer_id).single();
      const b = buyer as { email?: string; full_name?: string; language?: string } | null;
      if (b?.email) {
        await sendPaymentVerifiedEmail({
          to: b.email,
          name: b.full_name ?? "",
          invoiceNumber: i.invoice_number ?? invoiceId.slice(0, 8),
          amountEur: Number(i.total_eur ?? 0),
          auctionId: i.auction_id,
          locale: b.language,
        });
      }
    }
  } catch { /* email is best-effort */ }

  revalidatePath(`/admin/invoices/${invoiceId}`);
  revalidatePath("/admin/invoices");
  revalidatePath("/admin/finance");
  revalidatePath("/dashboard");
}
