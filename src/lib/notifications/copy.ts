import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createTranslator } from "@/i18n";
import { kycReasonText } from "@/lib/kyc-reasons";

// In-app notifications for buyers and inspectors, written in the recipient's
// language (profiles.language) — they used to be stored in English for
// everyone (Chase, 2026-12-14). The language is fixed when the notification
// is created, as for the e-mails; push notifications carry the same text.
//
// Buyer texts come from the web's translation files (notif.* keys): the same
// keys lib/notification-text uses to translate older English rows at display
// time, so one event reads the same everywhere. Inspector texts live below
// (inspectors have no web notification screen). Admin-facing notifications
// (payment proof submitted, vehicle ready for listing) stay English, like the
// admin panel.

export type NotifLocale = "en" | "de" | "fr" | "ar";
type Params = { vehicle?: string; note?: string; reason?: string; amount?: string };

type InspectorKey = "vehicleAssigned" | "inspectionAssigned" | "changesRequested";
type BuyerKey =
  | "kycVerified" | "kycRejected" | "kycPending"
  | "purchaseConfirmed" | "buyNowWon" | "auctionWon" | "outbid"
  | "counterAccepted" | "counterDeclined";
export type NotificationKey = InspectorKey | BuyerKey;

type Msg = { title: string; body: (p: Params) => string };
const INSPECTOR: Record<InspectorKey, Record<NotifLocale, Msg>> = {
  vehicleAssigned: {
    en: { title: "New vehicle assigned", body: (p) => (p.vehicle ? `New vehicle assigned: ${p.vehicle}` : "A vehicle has been assigned to you for inspection.") },
    de: { title: "Neues Fahrzeug zugewiesen", body: (p) => (p.vehicle ? `Neues Fahrzeug zugewiesen: ${p.vehicle}` : "Ihnen wurde ein Fahrzeug zur Prüfung zugewiesen.") },
    fr: { title: "Nouveau véhicule attribué", body: (p) => (p.vehicle ? `Nouveau véhicule attribué : ${p.vehicle}` : "Un véhicule vous a été attribué pour inspection.") },
    ar: { title: "تم تعيين مركبة جديدة", body: (p) => (p.vehicle ? `تم تعيين مركبة جديدة: ${p.vehicle}` : "تم تعيين مركبة لك لفحصها.") },
  },
  inspectionAssigned: {
    en: { title: "New inspection assigned", body: (p) => (p.vehicle ? `Inspection scheduled: ${p.vehicle}` : "An inspection has been scheduled for you.") },
    de: { title: "Neue Prüfung zugewiesen", body: (p) => (p.vehicle ? `Prüfung geplant: ${p.vehicle}` : "Für Sie wurde eine Prüfung geplant.") },
    fr: { title: "Nouvelle inspection attribuée", body: (p) => (p.vehicle ? `Inspection planifiée : ${p.vehicle}` : "Une inspection a été planifiée pour vous.") },
    ar: { title: "تم تعيين فحص جديد", body: (p) => (p.vehicle ? `تمت جدولة فحص: ${p.vehicle}` : "تمت جدولة فحص لك.") },
  },
  changesRequested: {
    en: { title: "Changes requested", body: (p) => (p.vehicle ? `Changes requested on ${p.vehicle}: ${p.note ?? ""}` : (p.note ?? "")) },
    de: { title: "Änderungen angefordert", body: (p) => (p.vehicle ? `Änderungen angefordert für ${p.vehicle}: ${p.note ?? ""}` : (p.note ?? "")) },
    fr: { title: "Modifications demandées", body: (p) => (p.vehicle ? `Modifications demandées pour ${p.vehicle} : ${p.note ?? ""}` : (p.note ?? "")) },
    ar: { title: "مطلوب تعديلات", body: (p) => (p.vehicle ? `مطلوب تعديلات على ${p.vehicle}: ${p.note ?? ""}` : (p.note ?? "")) },
  },
};

// Buyer key → notif.* key prefix in src/i18n/*.json.
const BUYER_PREFIX: Record<BuyerKey, string> = {
  kycVerified: "kycVerified",
  kycRejected: "kycRejected",
  kycPending: "kycPending",
  purchaseConfirmed: "purchaseConfirmed",
  buyNowWon: "wonBuyNow",
  auctionWon: "wonAuction",
  outbid: "outbid",
  counterAccepted: "counterAccepted",
  counterDeclined: "counterDeclined",
};

const INTL: Record<NotifLocale, string> = { en: "en-GB", de: "de-DE", fr: "fr-FR", ar: "ar-AE-u-nu-latn" };

export function notifLocale(lang: string | null | undefined): NotifLocale {
  const l = (lang ?? "").slice(0, 2).toLowerCase();
  return l === "de" || l === "fr" || l === "ar" ? l : "en";
}

/** "€62,500" / "62.500 €" in the recipient's language (whole euros). */
export function notifEur(amount: number, locale: NotifLocale): string {
  try {
    return new Intl.NumberFormat(INTL[locale], { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `€${Math.round(amount).toLocaleString("en-GB")}`;
  }
}

function isInspectorKey(key: NotificationKey): key is InspectorKey {
  return key in INSPECTOR;
}

export function notificationText(key: NotificationKey, locale: NotifLocale, params: Params = {}): { title: string; body: string } {
  if (isInspectorKey(key)) {
    const m = INSPECTOR[key][locale] ?? INSPECTOR[key].en;
    return { title: m.title, body: m.body(params) };
  }
  const t = createTranslator(locale);
  let prefix = BUYER_PREFIX[key];
  let bodyKey = `notif.${prefix}Body`;
  const values: Record<string, string> = { vehicle: params.vehicle ?? "", amount: params.amount ?? "" };
  if (key === "kycRejected" && params.reason) {
    prefix = "kycRejectedReason";
    bodyKey = "notif.kycRejectedReasonBody";
    values.reason = kycReasonText(params.reason, locale);
  }
  if ((key === "purchaseConfirmed" || key === "outbid") && !params.vehicle) bodyKey = `notif.${prefix}BodyNoVehicle`;
  return { title: t(`notif.${prefix}Title`), body: t(bodyKey, values) };
}

/** The recipient's language from their profile; English when unknown. */
export async function recipientLocale(client: SupabaseClient, userId: string): Promise<NotifLocale> {
  try {
    const { data } = await client.from("profiles").select("language").eq("id", userId).maybeSingle();
    return notifLocale((data as { language?: string | null } | null)?.language);
  } catch {
    return "en";
  }
}

/** Title and body for `userId`, in their language. `amountEur` is formatted for that language. */
export async function localizedNotification(
  client: SupabaseClient,
  userId: string,
  key: NotificationKey,
  params: Omit<Params, "amount"> & { amountEur?: number } = {},
): Promise<{ title: string; body: string }> {
  const locale = await recipientLocale(client, userId);
  const { amountEur, ...rest } = params;
  return notificationText(key, locale, { ...rest, ...(amountEur != null ? { amount: notifEur(amountEur, locale) } : {}) });
}
