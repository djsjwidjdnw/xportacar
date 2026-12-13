"use client";

// Admin editor for the RoRo port list in shipping_rates: transit days, active
// toggle, add a port. These rows are what the buyer's shipping options read
// (port list + transit window). Prices are NOT edited here — every invoice is
// priced by finalize_my_invoice() (€4,500 to any port), so a price column here
// could never reach a buyer; the stored base_price_eur is left as it is.

import { useState, useTransition } from "react";
import { Plus, Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { saveShippingRateAction, toggleShippingRateAction } from "@/app/(admin)/admin/settings/actions";
import { FALLBACK_RATES, type ShippingRate } from "@/lib/shipping";

const EMPTY = { destination_port: "", transit_days_min: "", transit_days_max: "" };

const routeKeyFor = (port: string) =>
  "roro_" + port.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

export function ShippingRatesEditor({ initialRates }: { initialRates: ShippingRate[] }) {
  const roro = (initialRates.length ? initialRates : FALLBACK_RATES).filter((r) => r.method === "roro");
  const [rows, setRows] = useState<ShippingRate[]>(roro);
  const [pending, start] = useTransition();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY);

  const patch = (rk: string, p: Partial<ShippingRate>) =>
    setRows((rs) => rs.map((r) => (r.route_key === rk ? { ...r, ...p } : r)));

  const save = (row: ShippingRate) => start(async () => {
    const res = await saveShippingRateAction({
      route_key: row.route_key, origin_port: row.origin_port, destination_port: row.destination_port,
      method: "roro", base_price_eur: Number(row.base_price_eur) || 0, rate_pct: row.rate_pct,
      transit_days_min: row.transit_days_min, transit_days_max: row.transit_days_max,
      active: row.active, notes: row.notes, sort_order: row.sort_order,
    });
    if (!res.ok) toast.err("Save failed", res.error);
    else toast.ok("Saved", row.destination_port ?? row.route_key);
  });

  const toggle = (row: ShippingRate) => start(async () => {
    const next = !row.active;
    patch(row.route_key, { active: next });
    const res = await toggleShippingRateAction(row.route_key, next);
    if (!res.ok) { patch(row.route_key, { active: row.active }); toast.err("Update failed", res.error); }
  });

  const addPort = () => start(async () => {
    const port = form.destination_port.trim();
    if (!port) { toast.err("Port name required"); return; }
    const route_key = routeKeyFor(port);
    if (rows.some((r) => r.route_key === route_key)) { toast.err("That port is already listed"); return; }
    const sort_order = Math.max(0, ...rows.map((r) => r.sort_order)) + 1;
    const min = form.transit_days_min ? Number(form.transit_days_min) : null;
    const max = form.transit_days_max ? Number(form.transit_days_max) : null;
    const res = await saveShippingRateAction({
      route_key, method: "roro", origin_port: "Dubai (Jebel Ali)", destination_port: port,
      base_price_eur: 0, transit_days_min: min, transit_days_max: max, active: true, notes: "Roll-on/Roll-off", sort_order,
    });
    if (!res.ok) { toast.err("Couldn't add the port", res.error); return; }
    toast.ok("Port added", port);
    setRows((rs) => [...rs, {
      id: route_key, route_key, origin_port: "Dubai (Jebel Ali)", destination_port: port, method: "roro",
      base_price_eur: 0, rate_pct: null, transit_days_min: min, transit_days_max: max,
      active: true, notes: "Roll-on/Roll-off", sort_order,
    }]);
    setForm(EMPTY); setAdding(false);
  });

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-grey-200 text-left text-[11px] uppercase tracking-wide text-grey-500">
              <th className="py-2 pr-3">Port</th>
              <th className="py-2 pr-3">Transit days</th>
              <th className="py-2 pr-3">Shown</th>
              <th className="py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.route_key} className={`border-b border-grey-100 ${row.active ? "" : "opacity-50"}`}>
                <td className="py-2 pr-3">
                  <p className="font-semibold text-grey-900">{row.destination_port ?? row.route_key.replace(/_/g, " ")}</p>
                  <p className="text-[11px] text-grey-400">RoRo from Dubai (Jebel Ali)</p>
                </td>
                <td className="py-2 pr-3">
                  <div className="flex items-center gap-1">
                    <Input type="number" value={row.transit_days_min == null ? "" : String(row.transit_days_min)}
                      onChange={(e) => patch(row.route_key, { transit_days_min: e.currentTarget.value ? Number(e.currentTarget.value) : null })}
                      className="h-9 w-16 tabular-nums" placeholder="min" aria-label="Minimum transit days" />
                    <span className="text-grey-400">–</span>
                    <Input type="number" value={row.transit_days_max == null ? "" : String(row.transit_days_max)}
                      onChange={(e) => patch(row.route_key, { transit_days_max: e.currentTarget.value ? Number(e.currentTarget.value) : null })}
                      className="h-9 w-16 tabular-nums" placeholder="max" aria-label="Maximum transit days" />
                  </div>
                </td>
                <td className="py-2 pr-3">
                  <input type="checkbox" checked={row.active} onChange={() => toggle(row)} disabled={pending}
                    aria-label={`Show ${row.destination_port ?? row.route_key}`}
                    className="size-4 rounded border-grey-300 text-brand-600" />
                </td>
                <td className="py-2">
                  <Button size="sm" variant="outline" onClick={() => save(row)} disabled={pending} className="h-9 gap-1.5">
                    <Save className="size-3.5" /> Save
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {adding ? (
        <div className="mt-4 grid gap-2 rounded-xl border border-grey-200 bg-grey-50 p-3 sm:grid-cols-5">
          <Input value={form.destination_port} onChange={(e) => setForm({ ...form, destination_port: e.currentTarget.value })} placeholder="Port, e.g. Southampton" className="h-9 sm:col-span-2" />
          <Input type="number" value={form.transit_days_min} onChange={(e) => setForm({ ...form, transit_days_min: e.currentTarget.value })} placeholder="Days min" className="h-9" />
          <Input type="number" value={form.transit_days_max} onChange={(e) => setForm({ ...form, transit_days_max: e.currentTarget.value })} placeholder="Days max" className="h-9" />
          <div className="flex gap-2">
            <Button size="sm" onClick={addPort} disabled={pending} className="h-9 flex-1">Add</Button>
            <Button size="sm" variant="outline" onClick={() => setAdding(false)} className="h-9">Cancel</Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setAdding(true)} className="mt-4 gap-1.5">
          <Plus className="size-4" /> Add port
        </Button>
      )}
    </div>
  );
}
