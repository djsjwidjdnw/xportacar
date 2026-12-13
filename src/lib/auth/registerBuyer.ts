import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendWelcomeEmail } from "@/lib/email";
import { signKycUploadToken } from "@/lib/kyc/uploadToken";
import { createTranslator, isLocale } from "@/i18n";
import { DEFAULT_LOCALE } from "@/lib/constants";

/** Supabase Auth error → our translated message (raw message as the fallback). */
export function authErrorMessage(t: (k: string) => string, err: { code?: string; message?: string; status?: number }): string {
  const code = err.code ?? "";
  if (code === "invalid_credentials") return t("authErr.invalidCredentials");
  if (code === "email_not_confirmed") return t("authErr.emailNotConfirmed");
  if (code === "user_already_exists" || code === "email_exists") return t("authErr.emailTaken");
  if (code === "weak_password") return t("authErr.passwordShort");
  if (code.startsWith("over_") || err.status === 429) return t("authErr.rateLimited");
  return err.message || t("authErr.generic");
}

// Shared buyer-registration core used by the web server action and the mobile
// /api/auth/register endpoint. Creates the auth user (which triggers Supabase's
// confirmation email when confirmation is enabled), upserts the profile, sends
// our welcome email, and mints a one-time KYC upload token so documents can be
// uploaded before the email is confirmed.

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://xportacar.com").replace(/\/+$/, "");

export interface RegisterInput {
  email: string;
  password: string;
  fullName: string;
  companyName?: string;
  country?: string;
  isBusiness?: boolean;
  locale?: string;
}

export interface RegisterResult {
  ok: boolean;
  error?: string;
  needsConfirm?: boolean; // true when no session was returned (confirmation on)
  hasSession?: boolean;
  uploadToken?: string;
}

export async function registerBuyer(
  supabase: SupabaseClient,
  input: RegisterInput,
): Promise<RegisterResult> {
  const locale = isLocale(input.locale) ? input.locale : DEFAULT_LOCALE;
  const t = createTranslator(locale);
  const email = input.email.trim();
  const fullName = input.fullName.trim();
  const companyName = (input.companyName ?? "").trim();
  const country = (input.country ?? "").trim();
  const isBusiness = !!input.isBusiness;

  if (!email || !input.password || !fullName) {
    return { ok: false, error: t("authErr.required") };
  }
  if (input.password.length < 8) {
    return { ok: false, error: t("authErr.passwordShort") };
  }
  if (isBusiness && !companyName) {
    return { ok: false, error: t("authErr.companyRequired") };
  }

  const { data, error } = await supabase.auth.signUp({
    email,
    password: input.password,
    options: {
      data: { full_name: fullName, company_name: companyName, country, role: "buyer" },
      emailRedirectTo: `${SITE_URL}/auth/confirm?next=/pending-verification`,
    },
  });
  if (error) return { ok: false, error: authErrorMessage(t, error) };
  if (!data.user) return { ok: false, error: t("authErr.createFailed") };

  // An address that already has an account: with confirmation on, Supabase
  // answers "success" with an obfuscated user that has no identities and a
  // random id (so it can't be used to probe accounts). Treat it as taken: no
  // welcome e-mail (anyone could otherwise re-send ours to any address), no
  // profile write, and no KYC upload token for an id that doesn't exist
  // (documents uploaded with it would be orphaned in storage).
  if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return { ok: false, error: t("authErr.emailTaken") };
  }

  // Safety net for the profile row (the handle_new_user trigger normally does
  // this). Service-role: when confirmation is on there is no session to satisfy
  // the self-insert RLS check.
  const admin = createAdminClient();
  await admin
    .from("profiles")
    .upsert(
      {
        id:              data.user.id,
        email,
        full_name:       fullName,
        company_name:    companyName || null,
        country:         country     || null,
        role:            "buyer",
        kyc_status:      "pending",
        kyc_is_business: isBusiness,
        // The language they registered in: every later e-mail uses it, and the
        // buyer app switches to it on launch (it prefers profile.language).
        language:        locale,
      },
      { onConflict: "id" },
    );

  await sendWelcomeEmail({ to: email, name: fullName, locale });
  await admin.from("automated_email_log").insert({ user_id: data.user.id, kind: "welcome" });

  return {
    ok: true,
    needsConfirm: !data.session,
    hasSession: !!data.session,
    uploadToken: signKycUploadToken(data.user.id) ?? undefined,
  };
}
