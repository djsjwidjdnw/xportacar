"use client";

// Structured door-to-door delivery address with OpenStreetMap (Nominatim)
// autofill. Typing in the street field debounces a lookup against our
// /api/geocode proxy (which attaches the required User-Agent server-side and
// restricts to EU + UK); picking a suggestion fills every field and stores the
// lat/lon used for the Haversine distance from Hamburg.

import { useEffect, useRef, useState } from "react";
import { Loader2, MapPin } from "lucide-react";

import { useLocale, useTranslations } from "@/i18n/provider";
import { regionName } from "@/lib/utils";

export interface DeliveryAddress {
  line1: string;
  line2: string;
  city: string;
  postalCode: string;
  country: string; // ISO 3166-1 alpha-2
  lat: number | null;
  lon: number | null;
}

export const EMPTY_DELIVERY_ADDRESS: DeliveryAddress = {
  line1: "", line2: "", city: "", postalCode: "", country: "", lat: null, lon: null,
};

// EU + UK door-to-door destinations (ISO-2 → name). Matches /api/geocode codes.
export const SHIP_COUNTRIES: { code: string; name: string }[] = [
  { code: "DE", name: "Germany" },
  { code: "NL", name: "Netherlands" },
  { code: "BE", name: "Belgium" },
  { code: "FR", name: "France" },
  { code: "AT", name: "Austria" },
  { code: "IT", name: "Italy" },
  { code: "ES", name: "Spain" },
  { code: "PT", name: "Portugal" },
  { code: "PL", name: "Poland" },
  { code: "CZ", name: "Czechia" },
  { code: "CH", name: "Switzerland" },
  { code: "DK", name: "Denmark" },
  { code: "SE", name: "Sweden" },
  { code: "NO", name: "Norway" },
  { code: "FI", name: "Finland" },
  { code: "IE", name: "Ireland" },
  { code: "LU", name: "Luxembourg" },
  { code: "GB", name: "United Kingdom" },
];

/** English country name (stored/emailed values stay English). */
export function countryName(code: string): string {
  return SHIP_COUNTRIES.find((c) => c.code === code.toUpperCase())?.name ?? code;
}

type Suggestion = {
  label: string; line1: string; line2: string; city: string;
  postalCode: string; country: string; lat: number; lon: number;
};

const inputCls = "h-10 w-full rounded-lg border border-grey-200 px-3 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100";
const labelCls = "mb-1 block text-[11px] font-semibold uppercase tracking-wide text-grey-500";

export function AddressAutocomplete({
  value, onChange,
}: {
  value: DeliveryAddress;
  onChange: (next: DeliveryAddress) => void;
}) {
  const t = useTranslations("address");
  const locale = useLocale();
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [noResults, setNoResults] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Bumped by every new lookup; a response that is no longer the latest is dropped.
  const seq = useRef(0);
  // Search only once the buyer types in the street field — a restored (saved)
  // address must not fire a lookup and pop the suggestion list on page load.
  const typed = useRef(false);
  const boxRef = useRef<HTMLDivElement | null>(null);

  // Close suggestions on outside click.
  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  // Debounced lookup off the street field (500ms → respects Nominatim 1 req/s).
  // Requires a country first and filters the geocoder to THAT country. Started
  // by the street and country handlers (never on load, never after a pick).
  const lookup = (line1: string, country: string) => {
    if (timer.current) clearTimeout(timer.current);
    const mine = ++seq.current;
    const q = line1.trim();
    setNoResults(false);
    if (!country || q.length < 3) { setSuggestions([]); setOpen(false); setLoading(false); return; }
    setLoading(true);
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}&country=${encodeURIComponent(country)}`);
        const data: { suggestions?: Suggestion[] } = await res.json();
        if (mine !== seq.current) return;
        const list = data.suggestions ?? [];
        setSuggestions(list);
        setOpen(list.length > 0);
        setNoResults(list.length === 0);
      } catch {
        if (mine !== seq.current) return;
        setSuggestions([]); setOpen(false); setNoResults(true);
      } finally {
        if (mine === seq.current) setLoading(false);
      }
    }, 500);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // Pick a suggestion → fill every field + store geocoded coordinates.
  const pick = (s: Suggestion) => {
    if (timer.current) clearTimeout(timer.current); // a pending lookup must not reopen the list
    seq.current++;
    setLoading(false);
    onChange({
      line1: s.line1 || value.line1,
      line2: s.line2 || value.line2,
      city: s.city || value.city,
      postalCode: s.postalCode || value.postalCode,
      country: s.country || value.country,
      lat: s.lat,
      lon: s.lon,
    });
    setOpen(false);
    setSuggestions([]);
  };

  // Manual edits (except apartment line) invalidate the geocoded coordinates.
  const setField = (patch: Partial<DeliveryAddress>, keepCoords = false) =>
    onChange({ ...value, ...patch, ...(keepCoords ? {} : { lat: null, lon: null }) });

  const hasCountry = !!value.country;
  const disabledCls = (base: string) => `${base} ${!hasCountry ? "cursor-not-allowed bg-grey-50 text-grey-400" : ""}`;

  return (
    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
      {/* 1. Country FIRST — gates the street autofill */}
      <div className="sm:col-span-2">
        <label className={labelCls}>{t("country")} *</label>
        <select
          value={value.country}
          onChange={(e) => { setField({ country: e.target.value }); if (typed.current) lookup(value.line1, e.target.value); }}
          className={inputCls}
        >
          <option value="">{t("selectCountry")}</option>
          {SHIP_COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>{regionName(c.code, locale)}</option>
          ))}
        </select>
      </div>

      {/* 2. Street line 1 — drives the autofill (enabled once a country is set) */}
      <div className="relative sm:col-span-2" ref={boxRef}>
        <label className={labelCls}>{t("street")} *</label>
        <div className="relative">
          <input
            value={value.line1}
            onChange={(e) => { typed.current = true; setField({ line1: e.target.value }); lookup(e.target.value, value.country); }}
            onFocus={() => suggestions.length > 0 && setOpen(true)}
            disabled={!hasCountry}
            placeholder={hasCountry ? t("streetPlaceholder") : t("countryFirst")}
            autoComplete="off"
            className={disabledCls(inputCls)}
          />
          {loading && (
            <Loader2 className="absolute end-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-grey-400" />
          )}
        </div>
        {hasCountry && loading && <p className="mt-1 text-xs text-grey-500">{t("searching")}</p>}
        {hasCountry && !loading && noResults && value.line1.trim().length >= 3 && (
          <p className="mt-1 text-xs text-grey-500">{t("noResults")}</p>
        )}
        {open && suggestions.length > 0 && (
          <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-grey-200 bg-white py-1 shadow-lg">
            {suggestions.map((s, i) => (
              <li key={`${s.lat},${s.lon},${i}`}>
                <button
                  type="button"
                  onClick={() => pick(s)}
                  className="flex w-full items-start gap-2 px-3 py-2 text-start text-sm hover:bg-brand-50"
                >
                  <MapPin className="mt-0.5 size-4 shrink-0 text-brand-500" />
                  <span className="text-grey-700">{s.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 3. Apartment / unit — optional, keeps coordinates */}
      <div className="sm:col-span-2">
        <label className={labelCls}>{t("line2")}</label>
        <input
          value={value.line2}
          onChange={(e) => setField({ line2: e.target.value }, true)}
          disabled={!hasCountry}
          placeholder={t("line2Placeholder")}
          autoComplete="off"
          className={disabledCls(inputCls)}
        />
      </div>

      {/* 4. Postal + City — autofilled but editable */}
      <div>
        <label className={labelCls}>{t("postalCode")} *</label>
        <input
          value={value.postalCode}
          onChange={(e) => setField({ postalCode: e.target.value })}
          disabled={!hasCountry}
          placeholder="80539"
          autoComplete="off"
          className={disabledCls(inputCls)}
        />
      </div>

      <div>
        <label className={labelCls}>{t("city")} *</label>
        <input
          value={value.city}
          onChange={(e) => setField({ city: e.target.value })}
          disabled={!hasCountry}
          placeholder={t("cityPlaceholder")}
          autoComplete="off"
          className={disabledCls(inputCls)}
        />
      </div>
    </div>
  );
}
