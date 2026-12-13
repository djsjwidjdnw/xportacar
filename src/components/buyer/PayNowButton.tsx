"use client";

import { useTransition } from "react";
import { CreditCard } from "lucide-react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { createCheckoutSessionAction } from "@/app/(buyer)/auction/[id]/won/actions";
import { useTranslations } from "@/i18n/provider";

// Card payment through Stripe Checkout. Payment is by wire transfer (see the
// invoice), so while Stripe isn't configured this renders nothing — a disabled
// "coming soon" button read as "you can't pay yet".
export function PayNowButton({
  invoiceId,
  stripeConfigured,
}: {
  invoiceId: string;
  stripeConfigured: boolean;
}) {
  const t = useTranslations("invoice");
  const [isPending, startTransition] = useTransition();

  if (!stripeConfigured) return null;

  const pay = () => {
    startTransition(async () => {
      const res = await createCheckoutSessionAction({ invoiceId });
      if (!res.ok || !res.url) {
        toast.err(t("checkoutFailed"), res.error);
        return;
      }
      window.location.href = res.url;
    });
  };

  return (
    <Button onClick={pay} disabled={isPending} size="lg" className="h-12 w-full text-base">
      <CreditCard className="size-4" />
      {isPending ? t("redirecting") : t("payNow")}
    </Button>
  );
}
