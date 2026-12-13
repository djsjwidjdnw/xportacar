// Display labels for values that are stored in canonical English in the
// database (fuel/transmission/body enums, KYC states, damage panel names the
// Inspector app writes). The stored value stays English; only the label is
// translated, with the raw value as the fallback for anything unknown.

type T = (key: string, values?: Record<string, string | number | null | undefined>) => string;

function lookup(t: T, key: string, fallback: string): string {
  const s = t(key);
  return s === key ? fallback : s;
}

export function enumLabel(
  t: T,
  group: "fuel" | "transmission" | "body" | "kyc" | "kycDoc" | "kycReview" | "role",
  value: string | null | undefined,
): string {
  if (!value) return "—";
  return lookup(t, `enums.${group}.${value}`, value);
}

/** "Front bumper" → damagePanels.front_bumper (canonical English panel names). */
export function damagePanelLabel(t: T, location: string | null | undefined): string {
  if (!location) return "—";
  const key = location.trim().toLowerCase().replace(/[^a-z]+/g, "_").replace(/^_|_$/g, "");
  return lookup(t, `damagePanels.${key}`, location);
}
