"use client";

// Currency conversion + display formatting.  Rates are intentionally
// hard-coded for now — wire a live FX feed in later without touching the
// pages that consume this hook.

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

import { useLocale } from "@/i18n/provider";

export type Currency = "EUR" | "USD" | "AED" | "GBP";
export const CURRENCIES: Currency[] = ["EUR", "USD", "AED", "GBP"];

// Reference rates relative to 1 EUR. AED is the platform's fixed rate (1 EUR =
// 3.92 AED): the vehicles trigger sync_vehicle_eur_from_aed() turns the seller's
// AED price into the EUR listing price with it, and the inspector app uses it
// too, so an AED 200,000 car shows as AED 200,000 again (3.97 showed 202,551).
// Keep all three in step. USD/GBP are display approximations.
const RATE_FROM_EUR: Record<Currency, number> = {
  EUR: 1,
  USD: 1.08,
  AED: 3.92,
  GBP: 0.86,
};

interface CurrencyValue {
  currency: Currency;
  setCurrency: (c: Currency) => void;
  format: (amountEur: number | null | undefined) => string;
  convert: (amountEur: number) => number;
}

const CurrencyContext = createContext<CurrencyValue | null>(null);

// Grouping and symbol position follow the UI language: en "€85,000",
// de "85.000 €", fr "85 000 €", ar "85,000 €" (Latin digits).
function formatAmount(amount: number, currency: Currency, locale = "en-GB"): string {
  try {
    return new Intl.NumberFormat(locale === "en" ? "en-GB" : locale, {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${Math.round(amount).toLocaleString("en-GB")}`;
  }
}

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const [currency, setCurrency] = useState<Currency>("EUR");

  const convert = useCallback(
    (amt: number) => amt * RATE_FROM_EUR[currency],
    [currency],
  );
  const format = useCallback(
    (amt: number | null | undefined) => {
      if (amt == null) return "—";
      return formatAmount(amt * RATE_FROM_EUR[currency], currency, locale);
    },
    [currency, locale],
  );

  const value = useMemo<CurrencyValue>(() => ({
    currency, setCurrency, convert, format,
  }), [currency, convert, format]);

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  const ctx = useContext(CurrencyContext);
  if (!ctx) {
    // Fall back to a no-op EUR formatter for SSR / when the provider
    // isn't mounted — callers can render server-side without crashing.
    return {
      currency: "EUR" as Currency,
      setCurrency: () => {},
      convert: (amt: number) => amt,
      format: (amt: number | null | undefined) => (amt == null ? "—" : formatAmount(amt, "EUR")),
    } satisfies CurrencyValue;
  }
  return ctx;
}
