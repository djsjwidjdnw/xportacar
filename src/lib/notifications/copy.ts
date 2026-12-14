import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { kycReasonText } from "@/lib/kyc-reasons";

// In-app notifications for buyers and inspectors, written in the recipient's
// language (profiles.language) — they used to be stored in English for
// everyone (Chase, 2026-12-14). Admin-facing notifications (payment proof
// submitted, vehicle ready for listing) stay English, like the admin panel.
// The language is fixed when the notification is created, as for the e-mails.

export type NotifLocale = "en" | "de" | "fr" | "ar";
type Params = { vehicle?: string; note?: string; reason?: string; amount?: string };
type Msg = { title: string; body: (p: Params) => string };

export type NotificationKey =
  | "vehicleAssigned" | "inspectionAssigned" | "changesRequested"
  | "kycVerified" | "kycRejected" | "kycPending"
  | "purchaseConfirmed" | "buyNowWon" | "auctionWon" | "outbid"
  | "counterAccepted" | "counterDeclined";

const COPY: Record<NotificationKey, Record<NotifLocale, Msg>> = {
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
  kycVerified: {
    en: { title: "Account verified", body: () => "Your account is verified — you can now buy vehicles on XportACar." },
    de: { title: "Konto verifiziert", body: () => "Ihr Konto ist verifiziert – Sie können jetzt Fahrzeuge auf XportACar kaufen." },
    fr: { title: "Compte vérifié", body: () => "Votre compte est vérifié — vous pouvez maintenant acheter des véhicules sur XportACar." },
    ar: { title: "تم التحقق من الحساب", body: () => "تم التحقق من حسابك — يمكنك الآن شراء المركبات على XportACar." },
  },
  kycRejected: {
    en: { title: "Verification needs attention", body: (p) => (p.reason ? `Your verification was declined. Reason: ${p.reason}` : "Your verification was declined. Please re-upload clear documents.") },
    de: { title: "Verifizierung erfordert Aufmerksamkeit", body: (p) => (p.reason ? `Ihre Verifizierung wurde abgelehnt. Grund: ${p.reason}` : "Ihre Verifizierung wurde abgelehnt. Bitte laden Sie gut lesbare Dokumente erneut hoch.") },
    fr: { title: "Vérification à revoir", body: (p) => (p.reason ? `Votre vérification a été refusée. Motif : ${p.reason}` : "Votre vérification a été refusée. Veuillez téléverser à nouveau des documents lisibles.") },
    ar: { title: "التحقق يحتاج إلى انتباه", body: (p) => (p.reason ? `تم رفض التحقق من حسابك. السبب: ${p.reason}` : "تم رفض التحقق من حسابك. يرجى إعادة رفع مستندات واضحة.") },
  },
  kycPending: {
    en: { title: "KYC review pending", body: () => "Your account has been moved back to pending review." },
    de: { title: "KYC-Prüfung ausstehend", body: () => "Ihr Konto wurde wieder auf „Prüfung ausstehend“ gesetzt." },
    fr: { title: "Vérification KYC en attente", body: () => "Votre compte est de nouveau en attente de vérification." },
    ar: { title: "مراجعة التحقق قيد الانتظار", body: () => "تمت إعادة حسابك إلى حالة انتظار المراجعة." },
  },
  purchaseConfirmed: {
    en: { title: "Purchase confirmed", body: (p) => `${p.vehicle ? `${p.vehicle} is yours. ` : ""}Choose shipping and confirm your order to receive your invoice.` },
    de: { title: "Kauf bestätigt", body: (p) => `${p.vehicle ? `${p.vehicle} gehört Ihnen. ` : ""}Wählen Sie den Versand und bestätigen Sie Ihre Bestellung, um Ihre Rechnung zu erhalten.` },
    fr: { title: "Achat confirmé", body: (p) => `${p.vehicle ? `${p.vehicle} est à vous. ` : ""}Choisissez la livraison et confirmez votre commande pour recevoir votre facture.` },
    ar: { title: "تم تأكيد الشراء", body: (p) => `${p.vehicle ? `أصبحت ${p.vehicle} لك. ` : ""}اختر الشحن وأكّد طلبك لتصلك الفاتورة.` },
  },
  buyNowWon: {
    en: { title: "You won this auction!", body: () => "Your Buy-Now purchase has been recorded. Our team will be in touch about shipping." },
    de: { title: "Sie haben diese Auktion gewonnen!", body: () => "Ihr Sofortkauf wurde erfasst. Unser Team meldet sich wegen des Versands." },
    fr: { title: "Vous avez remporté cette enchère !", body: () => "Votre achat immédiat a été enregistré. Notre équipe vous contactera pour la livraison." },
    ar: { title: "لقد فزت بهذا المزاد!", body: () => "تم تسجيل شرائك الفوري. سيتواصل فريقنا معك بشأن الشحن." },
  },
  auctionWon: {
    en: { title: "You won this auction!", body: () => "Your winning bid has been recorded. View your invoice and payment details." },
    de: { title: "Sie haben diese Auktion gewonnen!", body: () => "Ihr Höchstgebot wurde erfasst. Rechnung und Zahlungsdetails finden Sie bei Ihrer Bestellung." },
    fr: { title: "Vous avez remporté cette enchère !", body: () => "Votre enchère gagnante a été enregistrée. Consultez votre facture et les détails de paiement." },
    ar: { title: "لقد فزت بهذا المزاد!", body: () => "تم تسجيل مزايدتك الفائزة. اطّلع على فاتورتك وتفاصيل الدفع." },
  },
  outbid: {
    en: { title: "You have been outbid", body: (p) => (p.vehicle ? `${p.vehicle} — new top bid ${p.amount}` : `New top bid ${p.amount}`) },
    de: { title: "Sie wurden überboten", body: (p) => (p.vehicle ? `${p.vehicle} — neues Höchstgebot ${p.amount}` : `Neues Höchstgebot ${p.amount}`) },
    fr: { title: "Vous avez été surenchéri", body: (p) => (p.vehicle ? `${p.vehicle} — nouvelle meilleure offre ${p.amount}` : `Nouvelle meilleure offre ${p.amount}`) },
    ar: { title: "تمت المزايدة عليك", body: (p) => (p.vehicle ? `${p.vehicle} — أعلى مزايدة جديدة ${p.amount}` : `أعلى مزايدة جديدة ${p.amount}`) },
  },
  counterAccepted: {
    en: { title: "Counter-offer accepted", body: (p) => `Your offer of ${p.amount} was accepted. The auction has been closed.` },
    de: { title: "Gegenangebot angenommen", body: (p) => `Ihr Angebot über ${p.amount} wurde angenommen. Die Auktion ist geschlossen.` },
    fr: { title: "Contre-offre acceptée", body: (p) => `Votre offre de ${p.amount} a été acceptée. L’enchère est close.` },
    ar: { title: "تم قبول العرض المقابل", body: (p) => `تم قبول عرضك بقيمة ${p.amount}. تم إغلاق المزاد.` },
  },
  counterDeclined: {
    en: { title: "Counter-offer declined", body: (p) => `Your counter-offer of ${p.amount} was not accepted. Continue bidding in the auction.` },
    de: { title: "Gegenangebot abgelehnt", body: (p) => `Ihr Gegenangebot über ${p.amount} wurde nicht angenommen. Bieten Sie in der Auktion weiter.` },
    fr: { title: "Contre-offre refusée", body: (p) => `Votre contre-offre de ${p.amount} n’a pas été acceptée. Continuez à enchérir.` },
    ar: { title: "تم رفض العرض المقابل", body: (p) => `لم يتم قبول عرضك المقابل بقيمة ${p.amount}. تابع المزايدة في المزاد.` },
  },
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

export function notificationText(key: NotificationKey, locale: NotifLocale, params: Params = {}): { title: string; body: string } {
  const p = { ...params };
  if (key === "kycRejected" && p.reason) p.reason = kycReasonText(p.reason, locale);
  const m = COPY[key][locale] ?? COPY[key].en;
  return { title: m.title, body: m.body(p) };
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
