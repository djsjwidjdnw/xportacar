import {
  Settings as SettingsIcon, Building2, Mail, CreditCard, HardDrive,
  CheckCircle2, AlertCircle, Ship, BadgeEuro,
} from "lucide-react";

import { Breadcrumbs } from "@/components/shared/Breadcrumbs";
import { ShippingRatesEditor } from "@/components/admin/ShippingRatesEditor";
import type { ShippingRate } from "@/lib/shipping";
import { isStripeConfigured } from "@/lib/stripe";
import { createClient } from "@/lib/supabase/server";
import { getAppSettings } from "@/lib/settings";
import { formatEur, formatNumber } from "@/lib/utils";
import { DOOR_PER_KM_EUR, PLATFORM_FEE_PCT, PORT_FLAT_EUR, TUV_EUR } from "@/lib/distance";
import { LISTING_DAYS } from "@/lib/listing";
import { BANK } from "@/lib/bank";

export const metadata = { title: "Settings · Admin" };

// What the platform actually runs with. Everything a buyer pays is fixed in
// code (src/lib/distance.ts) and, authoritatively, in the database function
// finalize_my_invoice() (migrations 032/038) — so prices are shown here, not
// edited: an edit here could never reach an invoice. The one editable piece is
// the port list and transit days, which the shipping options do read.
export default async function AdminSettingsPage() {
  const supabase = await createClient();
  const stripeOk = isStripeConfigured();
  const emailOk  = !!process.env.RESEND_API_KEY;
  const { biddingEnabled, landingMode } = await getAppSettings();

  const { count: vehiclePhotos } = await supabase
    .from("vehicle_photos")
    .select("*", { count: "exact", head: true });
  const { count: kycDocs } = await supabase
    .from("kyc_submissions")
    .select("*", { count: "exact", head: true });

  const { data: shippingRatesRaw } = await supabase
    .from("shipping_rates")
    .select("*")
    .order("sort_order", { ascending: true });
  const shippingRates = (shippingRatesRaw ?? []) as ShippingRate[];

  const pct = `${(PLATFORM_FEE_PCT * 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}%`;

  return (
    <div className="px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <Breadcrumbs className="mb-5" items={[{ label: "Settings" }]} />
      <header className="mb-6">
        <h1 className="flex items-center gap-3 text-3xl font-extrabold tracking-tight text-grey-900">
          <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
            <SettingsIcon className="size-5" />
          </span>
          Settings
        </h1>
        <p className="mt-2 text-grey-600">
          What the platform runs with. Prices are fixed and shown here; the port list is editable.
        </p>
      </header>

      {/* Pricing — read-only, the figures every invoice uses */}
      <Section title="Pricing — what buyers pay" icon={BadgeEuro}>
        <Setting label="Platform fee" value={`${pct} of the vehicle price`} />
        <Setting label="Standard shipping" value={`${formatEur(PORT_FLAT_EUR)} to any listed port`} hint="RoRo from Dubai (Jebel Ali); the buyer picks the port below." />
        <Setting label="Door-to-door delivery" value={`${formatEur(PORT_FLAT_EUR)} + €${DOOR_PER_KM_EUR.toFixed(2)}/km`} hint="Road distance from Hamburg port to the delivery address." />
        <Setting label="German registration (TÜV)" value={formatEur(TUV_EUR)} hint="Optional extra, with either shipping option." />
        <Setting label="Listing duration" value={`${LISTING_DAYS} days`} hint="From publishing; then the listing expires and can be relisted." />
        <p className="pt-1 text-[11px] leading-relaxed text-grey-500">
          These are set in <code className="rounded bg-grey-100 px-1">src/lib/distance.ts</code> and in the database
          function <code className="rounded bg-grey-100 px-1">finalize_my_invoice()</code>, which prices every invoice.
          A change needs both: a code deploy and a migration.
        </p>
      </Section>

      {/* Ports + transit days — the only part of shipping_rates the site reads */}
      <section className="mt-6 rounded-2xl border border-grey-200 bg-white p-6 shadow-sm">
        <h2 className="mb-1 flex items-center gap-2 text-base font-bold text-grey-900">
          <Ship className="size-4 text-brand-600" />
          Ports and transit times
        </h2>
        <p className="mb-5 text-xs text-grey-500">
          The EU ports buyers can choose for standard shipping, and the transit window shown for each.
          Untick a port to hide it. Takes effect on the vehicle and order pages within the hour (web and app cache it).
        </p>
        <ShippingRatesEditor initialRates={shippingRates} />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Section title="Marketplace" icon={Building2}>
          <Setting label="Bidding" value={biddingEnabled ? "On — auctions" : "Off — fixed-price marketplace"} status={biddingEnabled ? "ok" : "warn"}
            hint="app_settings.bidding_enabled. Off: one price, Buy now, 7-day listings. On: auctions, bids and counter-offers return." />
          <Setting label="Landing mode" value={landingMode ? "On — pre-launch page shown" : "Off — marketplace open"} status={landingMode ? "warn" : "ok"}
            hint="Switched on the Pre-launch page." />
        </Section>

        <Section title="Email" icon={Mail}>
          <Setting
            label="Transactional mail"
            value={emailOk ? "Resend connected" : "Not configured"}
            status={emailOk ? "ok" : "warn"}
            hint={emailOk ? "RESEND_API_KEY is set." : "Set RESEND_API_KEY to send account, order and status e-mails."}
          />
          <Setting label="From address" value={process.env.RESEND_FROM ?? "XportACar <noreply@xportacar.com>"} />
          <Setting label="Templates" value="18, in English, German, French and Arabic" hint="Each user gets their profile language." />
        </Section>

        <Section title="Payments" icon={CreditCard}>
          <Setting label="Wire transfer" value={BANK.beneficiary} hint={`${BANK.bank} · BIC ${BANK.swift}. Printed on every invoice e-mail and PDF; buyers pay within 5 working days.`} />
          <Setting label="Currency" value="EUR" hint="AED, USD and GBP are display conversions only." />
          <Setting
            label="Card payments (Stripe)"
            value={stripeOk ? "Connected" : "Not configured"}
            status={stripeOk ? "ok" : "warn"}
            hint={stripeOk ? "Pay Now buttons are active." : "Not part of this phase; buyers pay by wire transfer."}
          />
        </Section>

        <Section title="Storage" icon={HardDrive}>
          <Setting label="Backend"           value="Supabase Storage" />
          <Setting label="Vehicle photos"    value={`${formatNumber(vehiclePhotos ?? 0)} photos`} />
          <Setting label="KYC documents"     value={`${formatNumber(kycDocs ?? 0)} documents`} />
          <Setting label="Database"          value="Supabase Postgres" status="ok" />
        </Section>
      </div>
    </div>
  );
}

// ------- helpers ----------------------------------------------------

function Section({
  title, icon: Icon, children,
}: {
  title: string;
  icon: typeof Building2;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-grey-200 bg-white p-6 shadow-sm">
      <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-grey-900">
        <Icon className="size-4 text-brand-600" />
        {title}
      </h2>
      <dl className="space-y-3">{children}</dl>
    </section>
  );
}

function Setting({
  label, value, hint, status,
}: {
  label: string;
  value: string;
  hint?: string;
  status?: "ok" | "warn";
}) {
  return (
    <div className="border-b border-grey-100 pb-3 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <dt className="text-sm text-grey-600">{label}</dt>
        <dd className="flex items-center gap-1.5">
          {status === "ok"   && <CheckCircle2 className="size-3.5 text-success-600" />}
          {status === "warn" && <AlertCircle className="size-3.5 text-warning-600" />}
          <span className="text-sm font-semibold text-grey-900">{value}</span>
        </dd>
      </div>
      {hint && <p className="mt-1 text-[11px] text-grey-500">{hint}</p>}
    </div>
  );
}
