// Finalize a buyer's shipping + extras selection from the MOBILE app, then send
// the invoice email. This is the mobile equivalent of the web server action
// finalizeInvoiceShippingAction — both call the same finalizeInvoiceAndEmail()
// core, so the email fires identically regardless of platform.
//
// POST /api/invoice/:id/finalize   Authorization: Bearer <supabase access token>
// body: { shippingMethod, shippingEur, distanceKm, shippingLine1, shippingLine2,
//         shippingCity, shippingPostalCode, shippingCountry, shippingLatitude,
//         shippingLongitude, extras: [{ name, price_eur }] }
import type { NextRequest } from "next/server";

import { createBearerClient } from "@/lib/supabase/bearer";
import { finalizeInvoiceAndEmail } from "@/lib/invoice/finalize";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const authHeader = req.headers.get("authorization");
  // Token-scoped client (anon key + the user's bearer token) — RLS-scoped to the
  // buyer, so no service-role key is needed (it was found stale in prod).
  const db = createBearerClient(authHeader);
  console.info(`[finalize] invoice=${id} authHeader=${authHeader ? "present" : "MISSING"}`);
  if (!db) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });

  const { data: { user }, error: uErr } = await db.auth.getUser();
  if (uErr || !user) {
    console.warn(`[finalize] getUser failed: ${uErr?.message ?? "no user"}`);
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  console.info(`[finalize] authed user=${user.id}`);

  // Ownership: RLS scopes this SELECT to the buyer's own invoices.
  const { data: inv } = await db
    .from("invoices").select("id, buyer_id").eq("id", id).maybeSingle();
  if (!inv || (inv as { buyer_id: string }).buyer_id !== user.id) {
    return Response.json({ ok: false, error: "not found" }, { status: 404 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const method = body.shippingMethod === "door_to_door" ? "door_to_door" : "standard";
  const extras = Array.isArray(body.extras)
    ? body.extras
        .filter((e: unknown) => e && typeof e === "object")
        .map((e: { name?: unknown; price_eur?: unknown }) => ({
          name: String(e.name ?? "Extra"),
          price_eur: Number(e.price_eur) || 0,
        }))
    : [];
  const num = (v: unknown) => (v == null || v === "" ? null : Number(v));
  const str = (v: unknown) => (v == null ? null : String(v));

  const res = await finalizeInvoiceAndEmail(db, {
    invoiceId: id,
    shippingMethod: method,
    shippingPort: str(body.shippingPort),
    shippingEur: Number(body.shippingEur) || 0,
    distanceKm: num(body.distanceKm),
    shippingLine1: str(body.shippingLine1),
    shippingLine2: str(body.shippingLine2),
    shippingCity: str(body.shippingCity),
    shippingPostalCode: str(body.shippingPostalCode),
    shippingCountry: str(body.shippingCountry),
    shippingLatitude: num(body.shippingLatitude),
    shippingLongitude: num(body.shippingLongitude),
    extras,
  });

  const status = res.ok ? 200 : 400;
  return Response.json(res, { status });
}
