"use client";

// Admin: change an order after the buyer declared payment (migration 046). The
// buyer can no longer change shipping, port, delivery address or TÜV (045); an
// admin can, here. Review first: the database prices the new order with the
// buyer's own pricing and returns the current and the new total. Save writes
// exactly what was reviewed; any change to the selection needs a new review,
// and a change made elsewhere in the meantime is refused (ORDER_CHANGED).

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import {
  AddressAutocomplete, EMPTY_DELIVERY_ADDRESS, type DeliveryAddress,
} from "@/components/buyer/AddressAutocomplete";
import { portLabel, TUV_EUR } from "@/lib/shipping";
import { cn } from "@/lib/utils";
import { useLocale, useTranslations } from "@/i18n/provider";
import {
  previewOrderChangeAction, saveOrderChangeAction,
  type OrderChangeRequest, type OrderSide,
} from "@/app/(admin)/admin/invoices/[id]/actions";

export interface CurrentOrder {
  method: "standard" | "door_to_door" | null;
  port: string | null;
  tuv: boolean;
  address: DeliveryAddress | null;
}

type Preview = { key: string; changed: boolean; before: OrderSide; after: OrderSide; forSelection: string };

export function ChangeOrderDialog({
  invoiceId, ports, current,
}: {
  invoiceId: string;
  /** Active RoRo destination ports, in display order. */
  ports: string[];
  current: CurrentOrder;
}) {
  const t = useTranslations("admin");
  const ts = useTranslations("shipping");
  const locale = useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pricing, startPricing] = useTransition();
  const [saving, startSaving] = useTransition();

  const initialPort = current.port && ports.some((p) => p.toLowerCase() === current.port!.toLowerCase())
    ? ports.find((p) => p.toLowerCase() === current.port!.toLowerCase())!
    : ports[0] ?? "Hamburg";
  const [door, setDoor] = useState(current.method === "door_to_door");
  const [port, setPort] = useState(initialPort);
  const [tuv, setTuv] = useState(current.tuv);
  const [address, setAddress] = useState<DeliveryAddress>(current.address ?? EMPTY_DELIVERY_ADDRESS);
  const [preview, setPreview] = useState<Preview | null>(null);

  const request: OrderChangeRequest = {
    invoiceId,
    method: door ? "door_to_door" : "standard",
    port: door ? null : port,
    tuv,
    address: door ? address : null,
  };
  const selection = JSON.stringify([request.method, request.port, request.tuv, request.address]);
  const reviewed = !!preview && preview.forSelection === selection;

  // Cents matter here (the fee): always two decimals.
  const eur = useMemo(() => new Intl.NumberFormat(locale === "en" ? "en-GB" : locale, {
    style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2,
  }), [locale]);

  const reset = () => {
    setDoor(current.method === "door_to_door");
    setPort(initialPort);
    setTuv(current.tuv);
    setAddress(current.address ?? EMPTY_DELIVERY_ADDRESS);
    setPreview(null);
  };

  const review = () => {
    startPricing(async () => {
      const res = await previewOrderChangeAction(request);
      if (!res.ok) { toast.err(t("changeOrder.reviewFailed"), res.error); return; }
      setPreview({ key: res.key, changed: res.changed, before: res.before, after: res.after, forSelection: selection });
    });
  };

  const save = () => {
    if (!preview || !reviewed || !preview.changed) return;
    startSaving(async () => {
      const res = await saveOrderChangeAction({ ...request, expectedKey: preview.key, expectedTotal: preview.after.totalEur });
      if (!res.ok) {
        toast.err(t("changeOrder.saveFailed"), res.error);
        // Changed elsewhere in the meantime: show the stored order, review again.
        if (res.code === "ORDER_CHANGED") { setPreview(null); router.refresh(); }
        return;
      }
      toast.ok(t("changeOrder.savedTitle"), t("changeOrder.savedBody", { total: eur.format(res.totalEur) }));
      setOpen(false);
      setPreview(null);
      router.refresh();
    });
  };

  const deliveryLabel = (s: OrderSide) =>
    s.method === "door_to_door"
      ? (s.distanceKm != null ? ts("doorLine", { km: s.distanceKm }) : ts("doorTitle"))
      : s.method === "standard"
        ? ts("methodPort", { port: portLabel(s.port ?? "Hamburg", ts) })
        : t("changeOrder.notConfirmed");
  const diff = preview ? Math.round((preview.after.totalEur - preview.before.totalEur) * 100) / 100 : 0;

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) reset(); }}>
      <DialogTrigger render={
        <Button className="h-10 gap-1.5">
          <Pencil className="size-4" />
          {t("changeOrder.button")}
        </Button>
      } />
      {/* sm:max-w-2xl: the base dialog is sm:max-w-sm, too narrow for the comparison. */}
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("changeOrder.title")}</DialogTitle>
          <DialogDescription>{t("changeOrder.intro")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Delivery: a RoRo port or door-to-door */}
          <fieldset>
            <legend className="text-xs font-semibold uppercase tracking-wide text-grey-500">{t("changeOrder.delivery")}</legend>
            <p className="mt-2 text-[11px] font-semibold text-grey-500">{ts("portGroup")}</p>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {ports.map((p) => (
                <Choice
                  key={p}
                  name="delivery"
                  checked={!door && port === p}
                  onChange={() => { setDoor(false); setPort(p); }}
                  label={portLabel(p, ts)}
                />
              ))}
            </div>
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-3">
              <Choice name="delivery" checked={door} onChange={() => setDoor(true)} label={ts("doorTitle")} />
            </div>
          </fieldset>

          {door && (
            <div className="rounded-xl border border-brand-100 bg-brand-50/40 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-grey-500">{t("changeOrder.address")}</p>
              <p className="mt-1 text-xs text-grey-600">{t("changeOrder.addressHint")}</p>
              <AddressAutocomplete value={address} onChange={setAddress} />
            </div>
          )}

          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-grey-200 bg-white px-4 py-3">
            <input type="checkbox" checked={tuv} onChange={(e) => setTuv(e.currentTarget.checked)} className="size-4 accent-brand-600" />
            <span className="min-w-0 flex-1 text-sm font-semibold text-grey-900">{ts("tuvTitle")}</span>
            <span className="text-sm font-bold text-brand-700">+ {eur.format(TUV_EUR)}</span>
          </label>

          {/* The review: current and new totals, side by side */}
          {reviewed && preview && (
            <div className="rounded-xl border border-grey-200 bg-grey-50 p-4" data-testid="order-review">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-start text-xs font-semibold uppercase tracking-wide text-grey-500">
                    <th className="pb-2 text-start font-semibold" />
                    <th className="pb-2 text-end font-semibold">{t("changeOrder.current")}</th>
                    <th className="w-6 pb-2" />
                    <th className="pb-2 text-end font-semibold">{t("changeOrder.new")}</th>
                  </tr>
                </thead>
                <tbody className="text-grey-800">
                  <ReviewRow label={t("changeOrder.rowDelivery")} before={deliveryLabel(preview.before)} after={deliveryLabel(preview.after)} />
                  <ReviewRow label={t("changeOrder.rowShipping")} before={eur.format(preview.before.shippingEur)} after={eur.format(preview.after.shippingEur)} />
                  <ReviewRow label={ts("tuvTitle")} before={preview.before.tuv ? eur.format(preview.before.extrasEur) : "–"} after={preview.after.tuv ? eur.format(preview.after.extrasEur) : "–"} />
                  <ReviewRow label={t("changeOrder.rowFee")} before={eur.format(preview.before.feeEur)} after={eur.format(preview.after.feeEur)} />
                  <ReviewRow label={t("changeOrder.rowTotal")} before={eur.format(preview.before.totalEur)} after={eur.format(preview.after.totalEur)} strong />
                </tbody>
              </table>
              {preview.after.method === "door_to_door" && preview.after.address && (
                <p className="mt-3 whitespace-pre-line text-xs text-grey-600">{preview.after.address}</p>
              )}
              <p className={cn("mt-3 text-sm font-semibold", diff > 0 ? "text-warning-700" : diff < 0 ? "text-success-700" : "text-grey-600")}>
                {preview.changed
                  ? t("changeOrder.difference", { amount: `${diff > 0 ? "+" : diff < 0 ? "−" : ""}${eur.format(Math.abs(diff))}` })
                  : t("changeOrder.unchanged")}
              </p>
            </div>
          )}
          {preview && !reviewed && (
            <p className="text-xs font-semibold text-warning-700">{t("changeOrder.reviewAgain")}</p>
          )}
        </div>

        <DialogFooter>
          <DialogClose render={<Button variant="outline" disabled={saving}>{t("changeOrder.cancel")}</Button>} />
          <Button variant="outline" onClick={review} disabled={pricing || saving}>
            {pricing ? t("changeOrder.reviewing") : t("changeOrder.review")}
          </Button>
          <Button onClick={save} disabled={!reviewed || !preview?.changed || saving || pricing}>
            {saving ? t("changeOrder.saving") : t("changeOrder.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Choice({ name, checked, onChange, label }: { name: string; checked: boolean; onChange: () => void; label: string }) {
  return (
    <label className={cn(
      "flex cursor-pointer items-center gap-2.5 rounded-lg border bg-white px-3 py-2.5 text-sm",
      checked ? "border-brand-500 ring-1 ring-brand-200" : "border-grey-200 hover:border-grey-300",
    )}>
      <input type="radio" name={name} checked={checked} onChange={onChange} className="size-4 accent-brand-600" />
      <span className="min-w-0 flex-1 font-medium text-grey-900">{label}</span>
    </label>
  );
}

function ReviewRow({ label, before, after, strong }: { label: string; before: string; after: string; strong?: boolean }) {
  const changed = before !== after;
  return (
    <tr className={cn("border-t border-grey-200", strong && "text-base font-bold text-grey-900")}>
      <td className="py-2 pe-3 text-grey-600">{label}</td>
      <td className="py-2 text-end tabular-nums">{before}</td>
      <td className="py-2 text-center text-grey-400">{changed ? <ArrowRight className="inline size-3.5 rtl:rotate-180" /> : null}</td>
      <td className={cn("py-2 text-end tabular-nums", changed && "font-semibold text-brand-700")}>{after}</td>
    </tr>
  );
}
