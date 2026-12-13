import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyInspectorPhotoToken } from "@/lib/kyc/uploadToken";

export const runtime = "nodejs";

const BUCKET = "inspector-docs"; // private
const MAX_BYTES = 10 * 1024 * 1024; // the bucket's own limit
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png" };

/**
 * The optional ID / business-card photo from the Inspector app's signup form.
 * Authorized by the token /api/auth/register-inspector returned (no session
 * exists before the e-mail is confirmed). Stored under <uid>/ in the private
 * bucket and linked on the inspector's application.
 *
 * FormData: token (string), photo (File, JPEG or PNG, ≤ 10 MB)
 */
export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "Expected multipart form data." }, { status: 400 });
  }

  const userId = verifyInspectorPhotoToken(String(form.get("token") ?? ""));
  if (!userId) return NextResponse.json({ ok: false, error: "Not authorized." }, { status: 401 });

  const photo = form.get("photo");
  if (!(photo instanceof File) || photo.size === 0) {
    return NextResponse.json({ ok: false, error: "Photo is missing or empty." }, { status: 400 });
  }
  if (photo.size > MAX_BYTES) return NextResponse.json({ ok: false, error: "Photo must be 10 MB or smaller." }, { status: 400 });
  const ext = EXT[photo.type];
  if (!ext) return NextResponse.json({ ok: false, error: "Use a JPG or PNG photo." }, { status: 400 });

  const admin = createAdminClient();
  const { data: app } = await admin
    .from("inspector_applications").select("id").eq("user_id", userId).maybeSingle();
  if (!app) return NextResponse.json({ ok: false, error: "No application found." }, { status: 404 });

  const key = `${userId}/idphoto-${Date.now()}.${ext}`;
  const { error: upErr } = await admin.storage
    .from(BUCKET)
    .upload(key, Buffer.from(await photo.arrayBuffer()), { contentType: photo.type, upsert: false });
  if (upErr) return NextResponse.json({ ok: false, error: "Upload failed." }, { status: 500 });

  const { error: linkErr } = await admin
    .from("inspector_applications").update({ id_photo_path: key }).eq("user_id", userId);
  if (linkErr) return NextResponse.json({ ok: false, error: "Could not save the photo." }, { status: 500 });

  return NextResponse.json({ ok: true });
}
