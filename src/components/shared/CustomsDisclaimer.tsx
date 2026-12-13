"use client";

import { AlertTriangle } from "lucide-react";

import { useTranslations } from "@/i18n/provider";
import { cn } from "@/lib/utils";

// The invoice PDF prints the English wording from src/lib/invoice/customs.ts.

// Prominent (not fine-print) customs/VAT disclaimer shown on shipping options
// and every invoice. Red + bold by design.
export function CustomsDisclaimer({ className }: { className?: string }) {
  const t = useTranslations("shipping");
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-lg border border-error-200 bg-error-50 px-4 py-3",
        className,
      )}
      role="note"
    >
      <AlertTriangle className="mt-0.5 size-5 shrink-0 text-error-600" />
      <p className="min-w-0 flex-1 break-words text-sm font-bold text-error-700">{t("customsDisclaimer")}</p>
    </div>
  );
}
