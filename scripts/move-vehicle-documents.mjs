// Move seller document photos out of the PUBLIC vehicle-photos bucket into the
// private vehicle-documents bucket (migration 042), and point their
// vehicle_photos rows at the new place.
//
//   node scripts/move-vehicle-documents.mjs           dry run: lists what would move
//   node scripts/move-vehicle-documents.mjs --apply   moves and rewrites
//
// Moves (Storage API, server-side; bytes never leave Supabase):
//   * every file a vehicle_photos row in category 'documents' points at in
//     vehicle-photos (the Inspector app used photos/<uid>/… for the door-jamb
//     VIN and registration slots and documents/<uid>/… for the document step);
//   * every other file under vehicle-photos/documents/ (uploads that never
//     became a row), so no document image stays public.
// Destination: documents/<uid>/<file> in vehicle-documents. Rows get the
// authenticated URL …/storage/v1/object/authenticated/vehicle-documents/<path>.
// Idempotent: a file already moved is only re-pointed. Reads
// NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local.
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");
const env = Object.fromEntries(
  fs.readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const BASE = env.NEXT_PUBLIC_SUPABASE_URL;
const sb = createClient(BASE, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const FROM = "vehicle-photos";
const TO = "vehicle-documents";
const PUBLIC_MARK = `/storage/v1/object/public/${FROM}/`;
const authUrl = (key) => `${BASE}/storage/v1/object/authenticated/${TO}/${key}`;

const destFor = (key) => {
  const parts = key.split("/");
  if (parts[0] === "documents") return key;
  // photos/<uid>/<file> (or any <prefix>/<uid>/<file>) → documents/<uid>/<file>
  return parts.length >= 3 ? ["documents", parts[1], parts.slice(2).join("/")].join("/") : `documents/_unknown/${parts.join("_")}`;
};
const exists = async (bucket, key) => {
  const i = key.lastIndexOf("/");
  const { data, error } = await sb.storage.from(bucket).list(key.slice(0, i), { search: key.slice(i + 1), limit: 1000 });
  if (error) throw new Error(`list ${bucket}/${key}: ${error.message}`);
  return (data ?? []).some((o) => o.name === key.slice(i + 1) && o.id);
};

// 1) rows that still point at the public bucket
const { data: rows, error: rowsErr } = await sb
  .from("vehicle_photos").select("id, vehicle_id, url").eq("category", "documents").like("url", `%${PUBLIC_MARK}%`);
if (rowsErr) throw new Error("read rows: " + rowsErr.message);
const work = new Map(); // src key -> { dest, rowIds[] }
for (const r of rows ?? []) {
  const src = decodeURIComponent(r.url.slice(r.url.indexOf(PUBLIC_MARK) + PUBLIC_MARK.length).split("?")[0]);
  const w = work.get(src) ?? { dest: destFor(src), rowIds: [] };
  w.rowIds.push(r.id);
  work.set(src, w);
}
// 2) unreferenced files under vehicle-photos/documents/<uid>/
const { data: folders, error: fErr } = await sb.storage.from(FROM).list("documents", { limit: 1000 });
if (fErr) throw new Error("list documents/: " + fErr.message);
for (const f of folders ?? []) {
  if (f.id) { // a file directly under documents/
    const key = `documents/${f.name}`;
    if (f.name !== ".emptyFolderPlaceholder" && !work.has(key)) work.set(key, { dest: key, rowIds: [] });
    continue;
  }
  const { data: files, error } = await sb.storage.from(FROM).list(`documents/${f.name}`, { limit: 1000 });
  if (error) throw new Error(`list documents/${f.name}: ${error.message}`);
  for (const o of files ?? []) {
    if (!o.id || o.name === ".emptyFolderPlaceholder") continue;
    const key = `documents/${f.name}/${o.name}`;
    if (!work.has(key)) work.set(key, { dest: key, rowIds: [] });
  }
}

console.log(`${APPLY ? "APPLY" : "dry run"}: ${work.size} file(s), ${(rows ?? []).length} row(s) to re-point`);
let moved = 0, already = 0, missing = 0, repointed = 0;
for (const [src, w] of work) {
  console.log(`  ${src} -> ${TO}/${w.dest}  (rows: ${w.rowIds.length})`);
  if (!APPLY) continue;
  if (await exists(FROM, src)) {
    if (await exists(TO, w.dest)) throw new Error(`both copies exist for ${src} — resolve by hand`);
    const { error } = await sb.storage.from(FROM).move(src, w.dest, { destinationBucket: TO });
    if (error) throw new Error(`move ${src}: ${error.message}`);
    if (!(await exists(TO, w.dest)) || (await exists(FROM, src))) throw new Error(`move not confirmed for ${src}`);
    moved++;
  } else if (await exists(TO, w.dest)) {
    already++;
  } else {
    missing++;
    console.warn(`  ! ${src}: in neither bucket — row(s) left unchanged`);
    continue;
  }
  if (w.rowIds.length) {
    const { error } = await sb.from("vehicle_photos").update({ url: authUrl(w.dest) }).in("id", w.rowIds);
    if (error) throw new Error(`re-point rows for ${src}: ${error.message}`);
    repointed += w.rowIds.length;
  }
}
if (APPLY) console.log(`moved ${moved}, already moved ${already}, missing ${missing}, rows re-pointed ${repointed}`);
