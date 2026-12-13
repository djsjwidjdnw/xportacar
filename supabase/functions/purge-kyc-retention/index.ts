// purge-kyc-retention — daily (pg_cron) deletion of KYC records and files kept
// for 5 years after an account was deleted (public.kyc_retained, migration
// 041). For every record whose purge_after has passed: remove its files from
// the private kyc-documents bucket through the Storage API (a plain DELETE on
// storage.objects would leave the files behind), then delete the record.
//
// Auth: shared secret (x-cron-secret == CRON_SECRET), like the other cron
// functions. Deploy: supabase functions deploy purge-kyc-retention --no-verify-jwt
// Schedule: supabase/manual/20261213_purge_kyc_retention_cron.sql

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function json(b: unknown, status = 200) {
  return new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
}

interface Retained {
  id: string;
  former_user_id: string;
  submissions: { file_url?: string | null }[] | null;
}

Deno.serve(async (req) => {
  const secret = Deno.env.get("CRON_SECRET") ?? "";
  if (!secret || req.headers.get("x-cron-secret") !== secret) return json({ error: "unauthorized" }, 401);

  const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
  const { data: due, error } = await db
    .from("kyc_retained")
    .select("id, former_user_id, submissions")
    .lt("purge_after", new Date().toISOString())
    .order("purge_after", { ascending: true })
    .limit(200);
  if (error) {
    console.error("[purge-kyc-retention] query failed:", error.message);
    return json({ error: error.message }, 500);
  }

  let records = 0;
  let files = 0;
  let skipped = 0;
  for (const r of (due ?? []) as Retained[]) {
    // Never touch the folder of a live account.
    const { data: live } = await db.from("profiles").select("id").eq("id", r.former_user_id).maybeSingle();
    if (live) { skipped++; console.warn(`[purge-kyc-retention] ${r.id}: account exists again, skipped`); continue; }

    const keys = new Set<string>();
    for (const s of r.submissions ?? []) {
      const k = s?.file_url ?? "";
      if (k && !/^https?:\/\//i.test(k) && k.startsWith(`${r.former_user_id}/`)) keys.add(k);
    }
    const { data: listed, error: listErr } = await db.storage.from("kyc-documents").list(r.former_user_id, { limit: 1000 });
    if (listErr) { skipped++; console.error(`[purge-kyc-retention] ${r.id}: list failed: ${listErr.message}`); continue; }
    for (const o of listed ?? []) if (o.name) keys.add(`${r.former_user_id}/${o.name}`);

    if (keys.size) {
      const { error: rmErr } = await db.storage.from("kyc-documents").remove([...keys]);
      if (rmErr) { skipped++; console.error(`[purge-kyc-retention] ${r.id}: remove failed: ${rmErr.message}`); continue; }
      files += keys.size;
    }
    const { error: delErr } = await db.from("kyc_retained").delete().eq("id", r.id);
    if (delErr) { skipped++; console.error(`[purge-kyc-retention] ${r.id}: record delete failed: ${delErr.message}`); continue; }
    records++;
  }

  console.log(`[purge-kyc-retention] purged records=${records} files=${files} skipped=${skipped}`);
  return json({ ok: true, records, files, skipped });
});
