import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendNewInspectorApplicationEmail, sendWelcomeEmail } from "@/lib/email";
import { signInspectorPhotoToken } from "@/lib/kyc/uploadToken";
import { createTranslator, isLocale } from "@/i18n";
import { DEFAULT_LOCALE } from "@/lib/constants";
import { authErrorMessage } from "@/lib/auth/registerBuyer";

// Inspector self-signup core for the Inspector app (/api/auth/register-inspector).
//
// With e-mail confirmation on, signUp returns no session, so the app could not
// write anything as the new user: its profile upsert, ID-photo upload and
// inspector_applications insert were all refused by RLS, and /api/notify/signup
// (which needs a session) never ran — phone, city, experience, the photo, the
// welcome e-mail and the admin alert were silently lost. Here the server does
// those writes with the service role, right after creating the auth user, and
// hands back a short-lived token for the optional ID photo.

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://xportacar.com").replace(/\/+$/, "");

export interface RegisterInspectorInput {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  country?: string;
  city?: string;
  experience?: string;
  confirmedStandards: boolean;
  locale?: string;
}

export interface RegisterInspectorResult {
  ok: boolean;
  error?: string;
  needsConfirm?: boolean;
  /** Authorizes one ID-photo upload to /api/inspector/id-photo for the next hour. */
  uploadToken?: string;
}

const clip = (s: string | undefined, max: number) => (s ?? "").trim().slice(0, max);

export async function registerInspector(
  supabase: SupabaseClient,
  input: RegisterInspectorInput,
): Promise<RegisterInspectorResult> {
  const locale = isLocale(input.locale) ? input.locale : DEFAULT_LOCALE;
  const t = createTranslator(locale);
  const email = input.email.trim();
  const fullName = clip(input.fullName, 120);
  const phone = clip(input.phone, 40);
  const country = clip(input.country, 80);
  const city = clip(input.city, 80);
  const experience = clip(input.experience, 2000);

  if (!email || !input.password || !fullName) return { ok: false, error: t("authErr.required") };
  if (input.password.length < 8) return { ok: false, error: t("authErr.passwordShort") };
  if (input.confirmedStandards !== true) return { ok: false, error: t("authErr.standardsRequired") };

  const { data, error } = await supabase.auth.signUp({
    email,
    password: input.password,
    options: {
      data: { full_name: fullName, country, role: "inspector" },
      emailRedirectTo: `${SITE_URL}/auth/confirm?next=/inspector-confirmed`,
    },
  });
  if (error) return { ok: false, error: authErrorMessage(t, error) };
  if (!data.user) return { ok: false, error: t("authErr.createFailed") };
  // Existing address: Supabase returns an obfuscated user with no identities.
  if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return { ok: false, error: t("authErr.emailTaken") };
  }

  const uid = data.user.id;
  const admin = createAdminClient();

  // The handle_new_user trigger made the profile; add what it doesn't carry.
  await admin.from("profiles").upsert(
    {
      id: uid,
      email,
      full_name: fullName,
      country: country || null,
      phone: phone || null,
      role: "inspector",
      kyc_status: "pending",
      language: locale,
    },
    { onConflict: "id" },
  );

  const { error: appErr } = await admin.from("inspector_applications").upsert(
    {
      user_id: uid,
      full_name: fullName,
      email,
      phone: phone || null,
      country: country || null,
      city: city || null,
      experience: experience || null,
      confirmed_standards: true,
      status: "approved", // self-signup is auto-approved (migration 013); admins can deactivate
    },
    { onConflict: "user_id" },
  );
  if (appErr) console.error("[register-inspector] application not saved:", appErr.message);

  await sendWelcomeEmail({ to: email, name: fullName, locale, role: "inspector" });
  await admin.from("automated_email_log").insert({ user_id: uid, kind: "welcome" });

  try {
    const { data: admins } = await admin
      .from("profiles").select("email, language").in("role", ["admin", "superadmin"]);
    for (const adm of (admins ?? []) as { email?: string | null; language?: string | null }[]) {
      if (!adm.email) continue;
      await sendNewInspectorApplicationEmail({
        to: adm.email,
        applicantName: fullName,
        applicantEmail: email,
        country: country || undefined,
        city: city || undefined,
        experience: experience || undefined,
        locale: adm.language ?? undefined,
      });
    }
  } catch (e) {
    console.error("[register-inspector] admin alert failed:", (e as Error)?.message);
  }

  return {
    ok: true,
    needsConfirm: !data.session,
    uploadToken: signInspectorPhotoToken(uid) ?? undefined,
  };
}
