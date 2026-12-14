// Trust band — sits between the hero and feature grid. Only claims the
// platform backs: the RoRo port count comes from the shipping code, and the
// "escrow" and "200-point inspection" badges are gone (payment is a bank
// transfer to XportACar; the inspection is 30 photos, documents, paint on 10
// panels and a damage map) — Chase, 2026-12-14.

import { BadgeCheck, Building2, Ship, Award } from "lucide-react";

import { getTranslations } from "@/i18n/server";
import { RORO_PORTS } from "@/lib/ports";

export async function TrustBadges() {
  const t = await getTranslations("landing");
  const ports = RORO_PORTS.length; // the port list in the code (6), not a hard-coded number
  const badges = [
    { icon: BadgeCheck, label: t("trustVerifiedSellers") },
    { icon: Building2,  label: t("trustEuDealers") },
    { icon: Ship,       label: t("trustRoroPorts", { count: ports }) },
    { icon: Award,      label: t("trustTuv") },
  ];
  return (
    <section className="border-y border-grey-100 bg-grey-50/40">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <p className="text-center text-xs font-semibold uppercase tracking-[0.16em] text-grey-500">
          {t("trustHeading")}
        </p>
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {badges.map((b) => (
            <div
              key={b.label}
              className="flex items-center gap-2.5 rounded-xl border border-grey-200 bg-white px-3.5 py-3 shadow-xs transition-shadow hover:shadow-md"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
                <b.icon className="size-4" />
              </span>
              <span className="text-xs font-semibold text-grey-700">{b.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
