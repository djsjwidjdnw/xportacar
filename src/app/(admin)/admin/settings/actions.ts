"use server";

import { revalidatePath } from "next/cache";

import { createClient } from "@/lib/supabase/server";

export interface SettingsResult {
  ok: boolean;
  error?: string;
}

// --------------------------------------------------------------------
// RoRo port list — admin-editable (transit days, shown/hidden, add a port);
// upsert by route_key. Prices are not read from this table (see the page).
// --------------------------------------------------------------------
async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase, error: "Not signed in." as string | null };
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!profile || !["admin", "superadmin"].includes(profile.role)) return { supabase, error: "Admin only." };
  return { supabase, error: null };
}

export interface ShippingRateInput {
  route_key: string;
  origin_port?: string | null;
  destination_port?: string | null;
  method: string;
  base_price_eur: number;
  rate_pct?: number | null;
  transit_days_min?: number | null;
  transit_days_max?: number | null;
  active?: boolean;
  notes?: string | null;
  sort_order?: number;
}

export async function saveShippingRateAction(input: ShippingRateInput): Promise<SettingsResult> {
  const { supabase, error: authErr } = await requireAdmin();
  if (authErr) return { ok: false, error: authErr };
  if (!input.route_key?.trim() || !input.method?.trim()) {
    return { ok: false, error: "Route key and method are required." };
  }
  const { error } = await supabase.from("shipping_rates").upsert({
    route_key:        input.route_key.trim(),
    origin_port:      input.origin_port ?? null,
    destination_port: input.destination_port ?? null,
    method:           input.method.trim(),
    base_price_eur:   Number(input.base_price_eur) || 0,
    rate_pct:         input.rate_pct ?? null,
    transit_days_min: input.transit_days_min ?? null,
    transit_days_max: input.transit_days_max ?? null,
    active:           input.active ?? true,
    notes:            input.notes ?? null,
    sort_order:       input.sort_order ?? 100,
    last_verified:    new Date().toISOString().slice(0, 10),
    updated_at:       new Date().toISOString(),
  }, { onConflict: "route_key" });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/settings");
  return { ok: true };
}

export async function toggleShippingRateAction(routeKey: string, active: boolean): Promise<SettingsResult> {
  const { supabase, error: authErr } = await requireAdmin();
  if (authErr) return { ok: false, error: authErr };
  const { error } = await supabase
    .from("shipping_rates")
    .update({ active, updated_at: new Date().toISOString() })
    .eq("route_key", routeKey);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/settings");
  return { ok: true };
}
