import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { registerInspector } from "@/lib/auth/registerInspector";

export const runtime = "nodejs";

// Inspector registration for the Inspector app. A stateless anon client so
// signUp sends Supabase's confirmation e-mail; the server then saves the
// application with the service role (see registerInspector) and returns a
// short-lived token for the optional ID photo (/api/inspector/id-photo).
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return NextResponse.json({ ok: false, error: "Server not configured." }, { status: 500 });
  }

  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const supabase = createSupabaseClient(url, anonKey, { auth: { persistSession: false } });
  const res = await registerInspector(supabase, {
    email: str(body.email),
    password: str(body.password),
    fullName: str(body.fullName),
    phone: str(body.phone),
    country: str(body.country),
    city: str(body.city),
    experience: str(body.experience),
    confirmedStandards: body.confirmedStandards === true,
    locale: str(body.locale) || undefined,
  });

  return NextResponse.json(res, { status: res.ok ? 200 : 400 });
}
