import {
  buildEmail, escapeHtml, pickLocale,
  type EmailContent, type EmailLocale, type Localized,
} from "./layout";

type Copy = {
  subject: string;
  heading: string;
  body: (dateStr: string) => string;
};

const COPY: Localized<Copy> = {
  en: {
    subject: "Your XportACar account has been deleted",
    heading: "Account deleted",
    body: (d) =>
      `Your XportACar account was deleted on <strong>${d}</strong>. Your data has been removed from our systems, except records the law requires us to keep: invoices, which have been anonymised, and KYC documents and verification records, which are kept for 5 years after deletion, stored privately and accessible only to XportACar administrators, and then deleted automatically.<br/><br/>We're sorry to see you go. You're welcome back any time.`,
  },
  de: {
    subject: "Ihr XportACar-Konto wurde gelöscht",
    heading: "Konto gelöscht",
    body: (d) =>
      `Ihr XportACar-Konto wurde am <strong>${d}</strong> gelöscht. Ihre Daten wurden aus unseren Systemen entfernt – ausgenommen Unterlagen, die wir gesetzlich aufbewahren müssen: Rechnungen, die anonymisiert wurden, sowie KYC-Dokumente und Verifizierungsdaten, die nach der Löschung 5 Jahre lang aufbewahrt, privat gespeichert und nur für XportACar-Administratoren zugänglich sind und danach automatisch gelöscht werden.<br/><br/>Schade, dass Sie gehen. Sie sind jederzeit wieder willkommen.`,
  },
  fr: {
    subject: "Votre compte XportACar a été supprimé",
    heading: "Compte supprimé",
    body: (d) =>
      `Votre compte XportACar a été supprimé le <strong>${d}</strong>. Vos données ont été retirées de nos systèmes, à l'exception des documents que la loi nous oblige à conserver : les factures, qui ont été anonymisées, et les documents KYC et données de vérification, conservés 5 ans après la suppression, stockés de manière privée et accessibles uniquement aux administrateurs de XportACar, puis supprimés automatiquement.<br/><br/>Nous sommes désolés de vous voir partir. Vous êtes le/la bienvenu(e) à tout moment.`,
  },
  ar: {
    subject: "تم حذف حسابك في XportACar",
    heading: "تم حذف الحساب",
    body: (d) =>
      `تم حذف حسابك في XportACar بتاريخ <strong>${d}</strong>. تمت إزالة بياناتك من أنظمتنا، باستثناء السجلات التي يُلزمنا القانون بالاحتفاظ بها: الفواتير التي تم إخفاء هويتها، ومستندات التحقق من الهوية (KYC) وسجلات التحقق التي تُحفظ لمدة 5 سنوات بعد الحذف، بشكل خاص ولا يطّلع عليها إلا مسؤولو XportACar، ثم تُحذف تلقائيًا.<br/><br/>يؤسفنا رحيلك. أنت مرحَّب بك للعودة في أي وقت.`,
  },
};

export function accountDeletedEmail(args: { dateStr: string; locale?: EmailLocale }): EmailContent {
  const c = pickLocale(COPY, args.locale);
  return buildEmail({
    subject: c.subject,
    heading: c.heading,
    bodyHtml: c.body(escapeHtml(args.dateStr)),
    dir: args.locale === "ar" ? "rtl" : "ltr",
    locale: args.locale,
  });
}
