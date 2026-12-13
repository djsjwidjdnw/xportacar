import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

// Seller document photos (vehicle_photos.category 'documents') live in the
// PRIVATE vehicle-documents bucket (migration 042); their rows store the
// authenticated URL …/storage/v1/object/authenticated/vehicle-documents/<path>,
// which a browser cannot open. Pages that show them (admin only) swap each for
// a short-lived signed URL. Signing goes through the caller's own client, so
// the bucket's policies decide (admins and the car's inspector).

const BUCKET = "vehicle-documents";
const AUTH_MARK = `/storage/v1/object/authenticated/${BUCKET}/`;
const TTL_SEC = 60 * 60; // 1 hour

export function vehicleDocPath(url: string | null | undefined): string | null {
  if (!url) return null;
  const i = url.indexOf(AUTH_MARK);
  return i < 0 ? null : decodeURIComponent(url.slice(i + AUTH_MARK.length).split("?")[0]);
}

/** Same photos, document URLs replaced by signed ones; a document that cannot be signed is left out. */
export async function signVehicleDocs<T extends { url: string }>(supabase: SupabaseClient, photos: T[]): Promise<T[]> {
  const paths = [...new Set(photos.map((p) => vehicleDocPath(p.url)).filter((p): p is string => !!p))];
  if (paths.length === 0) return photos;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths, TTL_SEC);
  const signed = new Map((data ?? []).filter((d) => d.path && d.signedUrl && !d.error).map((d) => [d.path as string, d.signedUrl]));
  return photos.flatMap((p) => {
    const path = vehicleDocPath(p.url);
    if (!path) return [p];
    const url = signed.get(path);
    return url ? [{ ...p, url }] : [];
  });
}
