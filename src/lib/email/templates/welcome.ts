import {
  buildEmail,
  pickLocale,
  SITE_URL,
  type EmailContent,
  type EmailLocale,
  type Localized,
} from "./layout";

type Copy = {
  subject: string;
  heading: (name: string) => string;
  headingNoName: string;
  bodyHtml: string;
  ctaLabel?: string;
};

const COPY: Localized<Copy> = {
  en: {
    subject: "Welcome to XportACar",
    heading: (name) => `Welcome, ${name}`,
    headingNoName: "Welcome to XportACar",
    bodyHtml: `Your trade account is live. Browse our inventory of UAE-sourced vehicles bound for Europe, each listed at a fixed price.<br/><br/>
        Before you buy, complete your KYC verification from your profile so you're cleared to purchase and pay.`,
    ctaLabel: "Browse marketplace",
  },
  de: {
    subject: "Willkommen bei XportACar",
    heading: (name) => `Willkommen, ${name}`,
    headingNoName: "Willkommen bei XportACar",
    bodyHtml: `Ihr Händlerkonto ist aktiv. Durchstöbern Sie unser Angebot an Fahrzeugen aus den VAE für den europäischen Markt — jedes zum Festpreis.<br/><br/>
        Schließen Sie vor dem Kauf Ihre KYC-Verifizierung in Ihrem Profil ab, damit Sie zum Kaufen und Bezahlen freigeschaltet sind.`,
    ctaLabel: "Marktplatz ansehen",
  },
  fr: {
    subject: "Bienvenue sur XportACar",
    heading: (name) => `Bienvenue, ${name}`,
    headingNoName: "Bienvenue sur XportACar",
    bodyHtml: `Votre compte professionnel est actif. Parcourez notre inventaire de véhicules en provenance des Émirats arabes unis à destination de l'Europe, chacun proposé à prix fixe.<br/><br/>
        Avant d'acheter, complétez votre vérification KYC depuis votre profil afin d'être autorisé à acheter et à payer.`,
    ctaLabel: "Parcourir le marché",
  },
  ar: {
    subject: "مرحبًا بك في XportACar",
    heading: (name) => `مرحبًا، ${name}`,
    headingNoName: "مرحبًا بك في XportACar",
    bodyHtml: `حسابك التجاري أصبح نشطًا. تصفّح مجموعتنا من المركبات القادمة من الإمارات والمتجهة إلى أوروبا، وكلّ منها معروضة بسعر ثابت.<br/><br/>
        قبل الشراء، أكمل التحقق من هويتك (KYC) من ملفك الشخصي حتى تتمكن من الشراء والدفع.`,
    ctaLabel: "تصفّح السوق",
  },
};

// Inspectors sign up in the Inspector app; they confirm their address and
// then work in that app — no marketplace or KYC talk, no web button.
const INSPECTOR_COPY: Localized<Copy> = {
  en: {
    subject: "Welcome to the XportACar inspector team",
    heading: (name) => `Welcome, ${name}`,
    headingNoName: "Welcome to the XportACar inspector team",
    bodyHtml: "Your inspector account has been created. Confirm your email address with the link we've just sent you, then sign in to the XportACar Inspector app to start submitting vehicle inspections.",
  },
  de: {
    subject: "Willkommen im XportACar-Inspektorenteam",
    heading: (name) => `Willkommen, ${name}`,
    headingNoName: "Willkommen im XportACar-Inspektorenteam",
    bodyHtml: "Ihr Inspektorkonto wurde erstellt. Bestätigen Sie Ihre E-Mail-Adresse über den Link, den wir Ihnen gerade gesendet haben, und melden Sie sich dann in der App XportACar Inspector an, um Fahrzeuginspektionen einzureichen.",
  },
  fr: {
    subject: "Bienvenue dans l'équipe d'inspecteurs XportACar",
    heading: (name) => `Bienvenue, ${name}`,
    headingNoName: "Bienvenue dans l'équipe d'inspecteurs XportACar",
    bodyHtml: "Votre compte inspecteur a été créé. Confirmez votre adresse e-mail grâce au lien que nous venons de vous envoyer, puis connectez-vous à l'application XportACar Inspector pour soumettre vos inspections de véhicules.",
  },
  ar: {
    subject: "مرحبًا بك في فريق فاحصي XportACar",
    heading: (name) => `مرحبًا، ${name}`,
    headingNoName: "مرحبًا بك في فريق فاحصي XportACar",
    bodyHtml: "تم إنشاء حساب الفاحص الخاص بك. أكّد بريدك الإلكتروني عبر الرابط الذي أرسلناه إليك للتو، ثم سجّل الدخول إلى تطبيق XportACar Inspector لبدء إرسال فحوصات المركبات.",
  },
};

export function welcomeEmail(args: { name: string; locale?: EmailLocale; role?: "buyer" | "inspector" }): EmailContent {
  const inspector = args.role === "inspector";
  const c = pickLocale(inspector ? INSPECTOR_COPY : COPY, args.locale);
  const name = args.name?.trim();
  const dir = args.locale === "ar" ? "rtl" : "ltr";
  return buildEmail({
    subject: c.subject,
    heading: name ? c.heading(name) : c.headingNoName,
    bodyHtml: c.bodyHtml,
    ctaUrl: inspector ? undefined : `${SITE_URL}/marketplace`,
    ctaLabel: c.ctaLabel,
    dir,
    locale: args.locale,
  });
}
