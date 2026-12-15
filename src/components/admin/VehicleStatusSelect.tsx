"use client";

import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";

import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { setVehicleStatusAction } from "@/app/(admin)/admin/actions";
import type { VehicleStatus } from "@/types";

const OPTIONS: { value: VehicleStatus; label: string }[] = [
  { value: "draft",                label: "Draft" },
  { value: "inspection_scheduled", label: "Inspection scheduled" },
  { value: "inspected",            label: "Inspected" },
  { value: "pending_review",       label: "Pending review" },
  { value: "changes_requested",    label: "Changes requested" },
  { value: "listed",               label: "Listed" },
  { value: "in_auction",           label: "In auction" },
  { value: "sold",                 label: "Sold" },
  { value: "payment_pending",      label: "Payment pending" },
  { value: "paid",                 label: "Paid" },
  { value: "collected",            label: "Collected" },
  { value: "shipped",              label: "Shipped" },
  { value: "picked_up",            label: "Picked up" },
  { value: "in_transit",           label: "In transit" },
  { value: "delivered",            label: "Delivered" },
];

export function VehicleStatusSelect({
  vehicleId,
  currentStatus,
  compact = false,
}: {
  vehicleId: string;
  currentStatus: VehicleStatus;
  compact?: boolean;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<VehicleStatus>(currentStatus);
  const [isPending, startTransition] = useTransition();
  // Follow the server's status: a lifecycle step (Mark as Picked Up / In
  // Transit / Delivered) or another change refreshes the page, and this used
  // to keep showing the status from when the page first loaded.
  const [shownServerStatus, setShownServerStatus] = useState<VehicleStatus>(currentStatus);
  if (currentStatus !== shownServerStatus) {
    setShownServerStatus(currentStatus);
    setStatus(currentStatus);
  }

  const onChange = (next: VehicleStatus) => {
    const prev = status;
    setStatus(next); // optimistic
    startTransition(async () => {
      const res = await setVehicleStatusAction(vehicleId, next);
      if (!res.ok) {
        setStatus(prev);
        toast.err("Status change failed", res.error);
        return;
      }
      toast.ok("Status updated", OPTIONS.find((o) => o.value === next)?.label);
      router.refresh();
    });
  };

  return (
    <Select value={status} items={OPTIONS} onValueChange={(v) => onChange(v as VehicleStatus)} disabled={isPending}>
      <SelectTrigger className={compact ? "h-7 text-xs" : "h-9 w-full"}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {OPTIONS.map((o) => (
          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
