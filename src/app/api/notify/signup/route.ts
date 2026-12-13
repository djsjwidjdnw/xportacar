// POST /api/notify/signup — legacy hook, kept for installed Inspector app builds
// that call it right after signup when signUp returned a session (only when
// e-mail confirmation is off). New registrations send these e-mails from the
// server routes (/api/auth/register, /api/auth/register-inspector).
//
// Sends the welcome e-mail (role-appropriate, in the user's language) and, for
// an inspector, alerts the admins — ONCE per account and only within a day of
// signup, recorded in automated_email_log (kind 'welcome'). Without that, any
// signed-in user could re-trigger it at will, and an inspector account could
// flood every admin inbox. Authenticated by the caller's Supabase JWT.

import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendWelcomeEmail, sendNewInspectorApplicationEmail } from "@/lib/email";

export const runtime = "nodejs";

const WINDOW_MS = 24 * 60 * 60 * 1000;

export async function POST(req: Request) {
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) return NextResponse.json({ ok: false, error: "Not signed in" }, { status: 401 });

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ ok: true, skipped: "no-admin-client" });
  }

  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  const user = userData?.user;
  if (userErr || !user) return NextResponse.json({ ok: false, error: "Invalid session" }, { status: 401 });

  const { data: profile } = await admin
    .from("profiles")
    .select("email, full_name, role, language, created_at")
    .eq("id", user.id)
    .single();
  const p = profile as {
    email?: string | null; full_name?: string | null; role?: string | null;
    language?: string | null; created_at?: string | null;
  } | null;
  if (!p) return NextResponse.json({ ok: true, skipped: "no-profile" });

  const created = Date.parse(p.created_at ?? "");
  if (!Number.isFinite(created) || Date.now() - created > WINDOW_MS) {
    return NextResponse.json({ ok: true, skipped: "not-new" });
  }
  const { count } = await admin
    .from("automated_email_log")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("kind", "welcome");
  if ((count ?? 0) > 0) return NextResponse.json({ ok: true, skipped: "already-sent" });
  // Record first, so concurrent or repeated calls stop here.
  await admin.from("automated_email_log").insert({ user_id: user.id, kind: "welcome" });

  const to = p.email ?? user.email ?? "";
  const name = p.full_name ?? "";
  const locale = p.language ?? undefined;
  const isInspector = p.role === "inspector";

  if (to) await sendWelcomeEmail({ to, name, locale, role: isInspector ? "inspector" : "buyer" });

  if (isInspector) {
    const { data: appRow } = await admin
      .from("inspector_applications")
      .select("full_name, email, country, city, experience")
      .eq("user_id", user.id)
      .maybeSingle();
    const a = appRow as
      | { full_name?: string | null; email?: string | null; country?: string | null; city?: string | null; experience?: string | null }
      | null;

    const { data: admins } = await admin
      .from("profiles")
      .select("email, language")
      .in("role", ["admin", "superadmin"]);

    for (const adm of (admins ?? []) as { email?: string | null; language?: string | null }[]) {
      if (!adm.email) continue;
      await sendNewInspectorApplicationEmail({
        to: adm.email,
        applicantName: a?.full_name ?? name,
        applicantEmail: a?.email ?? to,
        country: a?.country ?? undefined,
        city: a?.city ?? undefined,
        experience: a?.experience ?? undefined,
        locale: adm.language ?? undefined,
      });
    }
  }

  return NextResponse.json({ ok: true });
}
