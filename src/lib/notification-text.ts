// Since 2026-12-14 new notifications are written in the recipient's language
// (lib/notifications/copy). Older rows, and rows for English-language
// accounts, are canonical English: this translates the buyer-facing ones at
// display time into the viewer's UI language: an exact title match plus a body
// pattern that captures the dynamic parts (vehicle, amount, KYC reason).
// Anything not recognised (including rows already written in another
// language) is shown as stored.
import { kycReasonText } from "@/lib/kyc-reasons";

type T = (key: string, values?: Record<string, string | number | null | undefined>) => string;

interface Rule {
  title: string;
  key: string;                         // notif.<key>Title / notif.<key>Body
  body: RegExp;                        // positional captures, named by `fields`
  fields?: ("vehicle" | "amount" | "reason")[];
}

const RULES: Rule[] = [
  { title: "Purchase confirmed", key: "purchaseConfirmed", body: /^(?:(.+) is yours\. )?Choose shipping and confirm your order to receive your invoice\.$/, fields: ["vehicle"] },
  { title: "You won this auction!", key: "wonBuyNow", body: /^Your Buy-Now purchase has been recorded\. Our team will be in touch about shipping\.$/ },
  { title: "You won this auction!", key: "wonAuction", body: /^Your winning bid has been recorded\. View your invoice and payment details\.$/ },
  { title: "You won the auction!", key: "wonAuction", body: /^Your winning bid was accepted\. Review your invoice and complete payment\.$/ },
  { title: "Your account is verified", key: "kycVerified", body: /^Welcome aboard — you can now buy vehicles on the marketplace\.$/ },
  { title: "KYC verification was rejected", key: "kycRejected", body: /^Our compliance team rejected your submission\. Please re-upload clear documents\.$/ },
  { title: "KYC review pending", key: "kycPending", body: /^Your account has been moved back to pending review\.$/ },
  // English texts of the notif.* keys (lib/notifications/copy writes these for
  // English-language accounts).
  { title: "Verification was declined", key: "kycRejected", body: /^Our compliance team declined your submission\. Please re-upload clear documents\.$/ },
  { title: "Verification was declined", key: "kycRejectedReason", body: /^Your verification was declined\. Reason: ([\s\S]+)$/, fields: ["reason"] },
  { title: "Verification pending", key: "kycPending", body: /^Your account has been moved back to pending review\.$/ },
  // Older wording of the KYC review action (rows written before 2026-12-14).
  { title: "Account verified", key: "kycVerified", body: /^Your account is verified — you can now buy vehicles on XportACar\.$/ },
  { title: "Verification needs attention", key: "kycRejected", body: /^Your verification was declined\. Please re-upload clear documents\.$/ },
  { title: "Verification needs attention", key: "kycRejectedReason", body: /^Your verification was declined\. Reason: ([\s\S]+)$/, fields: ["reason"] },
  { title: "You have been outbid", key: "outbid", body: /^(?:(.+) — )?(?:new|New) top bid €([\d,.]+)$/, fields: ["vehicle", "amount"] },
  { title: "Counter-offer accepted", key: "counterAccepted", body: /^Your offer of €([\d,.]+) was accepted\. The auction has been closed\.$/, fields: ["amount"] },
  { title: "Counter-offer declined", key: "counterDeclined", body: /^Your counter-offer of €([\d,.]+) was not accepted\. Continue bidding in the auction\.$/, fields: ["amount"] },
];

export function localizeNotification(n: { title: string; body: string }, t: T, locale?: string): { title: string; body: string } {
  for (const r of RULES) {
    if (n.title !== r.title) continue;
    const m = r.body.exec(n.body ?? "");
    if (!m) continue;
    const vals: { vehicle?: string; amount?: string; reason?: string } = {};
    (r.fields ?? []).forEach((f, i) => { if (m[i + 1]) vals[f] = m[i + 1]; });
    const usesVehicle = (r.fields ?? []).includes("vehicle");
    const bodyKey = usesVehicle && !vals.vehicle ? `notif.${r.key}BodyNoVehicle` : `notif.${r.key}Body`;
    const titleKey = `notif.${r.key}Title`;
    const title = t(titleKey);
    const body = t(bodyKey, {
      vehicle: vals.vehicle ?? "",
      amount: vals.amount ? `€${vals.amount}` : "",
      reason: vals.reason ? kycReasonText(vals.reason, locale) : "",
    });
    return { title: title === titleKey ? n.title : title, body: body === bodyKey ? n.body : body };
  }
  return n;
}
