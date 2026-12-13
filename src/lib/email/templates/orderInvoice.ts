import {
  ltr,
  buildEmail,
  escapeHtml,
  eur,
  pickLocale,
  SITE_URL,
  type EmailContent,
  type EmailLocale,
  type Localized,
} from "./layout";

// Real receivables details (provided by the client). Both accounts are shown so
// EU buyers can wire in EUR and UAE/regional buyers in AED. The invoice PDF
// attached to this email carries the same details.
const BANK = {
  beneficiary: "Global Business Consultancy L.L.C FZ",
  bank: "WIO Bank, Etihad Airways Centre 5th Floor, Abu Dhabi, UAE",
  swift: "WIOBAEADXXX",
  ibanEur: "AE46 0860 0000 0977 0643 954",
  ibanAed: "AE94 0860 0000 0944 9287 910",
};

type Copy = {
  subject: (num: string) => string;
  heading: string;
  intro: (vehicleHtml: string, numHtml: string) => string;
  rowVehicle: string;
  rowFee: string;
  rowShipping: string;
  shipStandard: string;
  shipDoor: (km: string) => string;
  extraTuv: string;
  rowTotal: string;
  payHeading: string;
  payIntro: string;
  lBeneficiary: string;
  lBank: string;
  lBic: string;
  lEurIban: string;
  lAedIban: string;
  lReference: string;
  deliverTo: string;
  deadline: string;
  ctaLabel: string;
};

const COPY: Localized<Copy> = {
  en: {
    subject: (num) => `Your XportACar invoice ${num}`,
    heading: "Your invoice is ready",
    intro: (veh, num) => `Thank you for your purchase of <strong>${veh}</strong>. Invoice <strong>${num}</strong> is ready — the breakdown and payment details are below, and the full invoice is attached as a PDF.`,
    rowVehicle: "Vehicle price", rowFee: "Platform fee (2.9%)", rowShipping: "Shipping", rowTotal: "Total due",
    shipStandard: "Standard port shipping", shipDoor: (km) => `Door-to-door delivery (${km} km)`, extraTuv: "German registration (TÜV)",
    payHeading: "How to pay",
    payIntro: "Pay by wire transfer within 5 working days of the invoice date to one of the accounts below:",
    lBeneficiary: "Beneficiary", lBank: "Bank", lBic: "BIC / SWIFT", lEurIban: "EUR IBAN", lAedIban: "AED IBAN", lReference: "Reference",
    deliverTo: "Deliver to",
    deadline: "Payment is due within 5 working days of the invoice date. Shipping begins once payment is confirmed.",
    ctaLabel: "View invoice PDF",
  },
  de: {
    subject: (num) => `Ihre XportACar-Rechnung ${num}`,
    heading: "Ihre Rechnung ist bereit",
    intro: (veh, num) => `Vielen Dank für Ihren Kauf von <strong>${veh}</strong>. Rechnung <strong>${num}</strong> ist bereit — die Aufschlüsselung und Zahlungsdaten finden Sie unten; die vollständige Rechnung ist als PDF angehängt.`,
    rowVehicle: "Fahrzeugpreis", rowFee: "Plattformgebühr (2,9 %)", rowShipping: "Versand", rowTotal: "Fälliger Gesamtbetrag",
    shipStandard: "Standardversand zum Hafen", shipDoor: (km) => `Haus-zu-Haus-Lieferung (${km} km)`, extraTuv: "Deutsche Zulassung (TÜV)",
    payHeading: "So bezahlen Sie",
    payIntro: "Zahlen Sie per Überweisung innerhalb von 5 Werktagen ab Rechnungsdatum auf eines der folgenden Konten:",
    lBeneficiary: "Begünstigter", lBank: "Bank", lBic: "BIC / SWIFT", lEurIban: "EUR IBAN", lAedIban: "AED IBAN", lReference: "Verwendungszweck",
    deliverTo: "Lieferadresse",
    deadline: "Die Zahlung ist innerhalb von 5 Werktagen ab Rechnungsdatum fällig. Der Versand beginnt nach Zahlungsbestätigung.",
    ctaLabel: "Rechnungs-PDF ansehen",
  },
  fr: {
    subject: (num) => `Votre facture XportACar ${num}`,
    heading: "Votre facture est prête",
    intro: (veh, num) => `Merci pour votre achat de <strong>${veh}</strong>. La facture <strong>${num}</strong> est prête — le détail et les coordonnées de paiement figurent ci-dessous, et la facture complète est jointe en PDF.`,
    rowVehicle: "Prix du véhicule", rowFee: "Frais de plateforme (2,9 %)", rowShipping: "Expédition", rowTotal: "Total dû",
    shipStandard: "Expédition standard vers un port", shipDoor: (km) => `Livraison porte-à-porte (${km} km)`, extraTuv: "Immatriculation allemande (TÜV)",
    payHeading: "Comment payer",
    payIntro: "Payez par virement bancaire sous 5 jours ouvrés à compter de la date de facture sur l'un des comptes ci-dessous :",
    lBeneficiary: "Bénéficiaire", lBank: "Banque", lBic: "BIC / SWIFT", lEurIban: "IBAN EUR", lAedIban: "IBAN AED", lReference: "Référence",
    deliverTo: "Adresse de livraison",
    deadline: "Le paiement est dû sous 5 jours ouvrés à compter de la date de facture. L'expédition commence une fois le paiement confirmé.",
    ctaLabel: "Voir la facture PDF",
  },
  ar: {
    subject: (num) => `فاتورتك من XportACar ${num}`,
    heading: "فاتورتك جاهزة",
    intro: (veh, num) => `شكرًا لشرائك <strong>${veh}</strong>. الفاتورة <strong>${num}</strong> جاهزة — التفاصيل وبيانات الدفع أدناه، والفاتورة الكاملة مرفقة بصيغة PDF.`,
    rowVehicle: "سعر المركبة", rowFee: "رسوم المنصة (2.9%)", rowShipping: "الشحن", rowTotal: "الإجمالي المستحق",
    shipStandard: "الشحن القياسي إلى الميناء", shipDoor: (km) => `التسليم من الباب إلى الباب (${km} كم)`, extraTuv: "التسجيل الألماني (TÜV)",
    payHeading: "كيفية الدفع",
    payIntro: "ادفع عبر التحويل البنكي خلال 5 أيام عمل من تاريخ الفاتورة إلى أحد الحسابين أدناه:",
    lBeneficiary: "المستفيد", lBank: "البنك", lBic: "السويفت / BIC", lEurIban: "آيبان اليورو", lAedIban: "آيبان الدرهم", lReference: "المرجع",
    deliverTo: "عنوان التسليم",
    deadline: "يُستحق الدفع خلال 5 أيام عمل من تاريخ الفاتورة. يبدأ الشحن بعد تأكيد الدفع.",
    ctaLabel: "عرض الفاتورة PDF",
  },
};

function row(label: string, amountHtml: string, opts?: { bold?: boolean; align: "left" | "right" }): string {
  const w = opts?.bold ? "700" : "400";
  const color = opts?.bold ? "#101828" : "#475467";
  const start = opts?.align === "right" ? "right" : "left";
  const end = opts?.align === "right" ? "left" : "right";
  return `<tr>
    <td style="padding:8px 0;border-bottom:1px solid #eaecf0;font-size:14px;font-weight:${w};color:${color};text-align:${start};">${label}</td>
    <td style="padding:8px 0;border-bottom:1px solid #eaecf0;font-size:14px;font-weight:${w};color:${color};text-align:${end};white-space:nowrap;">${amountHtml}</td>
  </tr>`;
}

export function orderInvoiceEmail(args: {
  invoiceNumber: string;
  invoiceId: string;
  vehicleTitle: string;
  hammerEur: number;
  feeEur: number;
  shippingEur: number;
  shippingLabel?: string;
  /** Preferred over shippingLabel: the template words it in the buyer's language. */
  shippingMethod?: "standard" | "door_to_door" | null;
  distanceKm?: number | null;
  shippingAddress?: string | null;
  /** Login-free signed PDF URL. Falls back to the session-gated route URL. */
  pdfUrl?: string;
  extras?: { name: string; priceEur: number }[];
  totalEur: number;
  locale?: EmailLocale;
}): EmailContent {
  const c = pickLocale(COPY, args.locale);
  const rtl = args.locale === "ar";
  const align: "left" | "right" = rtl ? "right" : "left";
  const num = escapeHtml(args.invoiceNumber);
  const veh = ltr(escapeHtml(args.vehicleTitle));

  const shipLabel = args.shippingMethod === "door_to_door"
    ? c.shipDoor(args.distanceKm != null ? String(args.distanceKm) : "—")
    : args.shippingMethod === "standard" ? c.shipStandard
    : args.shippingLabel ? escapeHtml(args.shippingLabel) : c.rowShipping;
  const extras = (args.extras ?? []).filter((e) => (Number(e.priceEur) || 0) > 0);
  const rows = [
    row(c.rowVehicle, eur(args.hammerEur, args.locale), { align }),
    row(c.rowFee, eur(args.feeEur, args.locale), { align }),
    ...(args.shippingEur > 0 ? [row(shipLabel, eur(args.shippingEur, args.locale), { align })] : []),
    ...extras.map((e) => row(/t(ü|ue|u)v/i.test(e.name) ? c.extraTuv : escapeHtml(e.name), eur(e.priceEur, args.locale), { align })),
    row(c.rowTotal, `<span style="color:#1570EF;">${eur(args.totalEur, args.locale)}</span>`, { bold: true, align }),
  ].join("");

  const gap = rtl ? "4px 0 4px 12px" : "4px 12px 4px 0"; // label/value gap on the label's inner side
  const bankRow = (label: string, value: string) =>
    `<tr><td style="padding:${gap};font-size:13px;color:#667085;white-space:nowrap;vertical-align:top;text-align:${align};">${label}</td><td style="padding:4px 0;font-size:13px;font-weight:600;color:#101828;text-align:${align};">${value}</td></tr>`;

  const addressLines = (args.shippingAddress ?? "")
    .split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const deliverBlock = addressLines.length > 0
    ? `<div style="margin-top:18px;background:#f9fafb;border:1px solid #eaecf0;border-radius:10px;padding:14px;">
        <p style="margin:0 0 4px;font-size:13px;font-weight:700;color:#101828;text-align:${align};">${c.deliverTo}</p>
        <p style="margin:0;font-size:13px;color:#475467;line-height:1.5;text-align:${align};">${addressLines.map((l) => ltr(escapeHtml(l))).join("<br>")}</p>
      </div>`
    : "";

  const bodyHtml = `${c.intro(veh, num)}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;border-collapse:collapse;">${rows}</table>
    ${deliverBlock}
    <div style="margin-top:22px;background:#f9fafb;border:1px solid #eaecf0;border-radius:10px;padding:16px;">
      <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:#101828;text-align:${align};">${c.payHeading}</p>
      <p style="margin:0 0 10px;font-size:13px;color:#475467;text-align:${align};">${c.payIntro}</p>
      <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
        ${bankRow(c.lBeneficiary, escapeHtml(BANK.beneficiary))}
        ${bankRow(c.lBank, escapeHtml(BANK.bank))}
        ${bankRow(c.lBic, escapeHtml(BANK.swift))}
        ${bankRow(c.lEurIban, escapeHtml(BANK.ibanEur))}
        ${bankRow(c.lAedIban, escapeHtml(BANK.ibanAed))}
        ${bankRow(c.lReference, ltr(num))}
      </table>
    </div>
    <p style="margin:16px 0 0;font-size:12px;color:#98a2b3;text-align:${align};">${c.deadline}</p>`;

  return buildEmail({
    subject: c.subject(args.invoiceNumber),
    heading: c.heading,
    bodyHtml,
    ctaUrl: args.pdfUrl ?? `${SITE_URL}/api/invoice/${args.invoiceId}/pdf`,
    ctaLabel: c.ctaLabel,
    dir: rtl ? "rtl" : "ltr",
    locale: args.locale,
  });
}
