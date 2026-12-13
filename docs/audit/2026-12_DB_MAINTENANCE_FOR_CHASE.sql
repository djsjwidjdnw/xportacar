-- =====================================================================
-- Database maintenance — NOT applied by the December 2026 audit.
-- These statements delete rows or rewrite tables, so they are yours to run
-- (dashboard SQL editor, as postgres). Audit log: docs/audit/AUDIT_2026-12.md #32.
--
-- Why: between 26 Nov and 13 Dec ~01:00 UTC about 10% of pg_cron runs failed
-- with "job startup timeout", and Vercel logged statement timeouts on the
-- vehicle and auction pages and runtime timeouts on "/" (9–12 Dec). Read on
-- 13 Dec:
--   net._http_response    119 MB for ~198 live rows (pg_net's response store;
--                         every cron call writes one row, kept 6 h). Last
--                         autovacuum 5 Aug. pg_net's own cleanup query has run
--                         229,279 times at 2.5 s on average, max 29 min.
--   cron.job_run_details  65 MB, ~93k–146k rows, never trimmed (pg_cron keeps
--                         every run forever). Last autovacuum 7 Oct.
-- The dead-tuple counters read 0 (statistics were reset), so autovacuum does
-- not see the bloat on its own.
-- =====================================================================

-- 1) Reclaim pg_net's response table. Its rows are transient (6 h TTL); VACUUM
--    FULL rewrites the table compactly and holds an exclusive lock for the few
--    seconds it takes (pg_net waits, nothing is lost: requests are queued in
--    net.http_request_queue, not here).
vacuum full verbose net._http_response;

-- 2) Trim pg_cron history to the last 7 days (it is only a log: run status and
--    messages). Check the count first if you like:
--      select count(*) from cron.job_run_details where end_time < now() - interval '7 days';
delete from cron.job_run_details where end_time < now() - interval '7 days';
vacuum full verbose cron.job_run_details;

-- 3) Keep it trimmed: a daily job at 03:17 UTC.
select cron.schedule(
  'cron-history-cleanup',
  '17 3 * * *',
  $$ delete from cron.job_run_details where end_time < now() - interval '7 days' $$
);

-- 4) Optional, a business call: close-expired-auctions runs every 2 minutes
--    (720 pg_net calls a day). The marketplace already hides a listing the
--    moment its end_time passes, so every 10 minutes would do the same job with
--    a fifth of the traffic:
--      select cron.alter_job(
--        (select jobid from cron.job where jobname = 'close-expired-auctions'),
--        schedule := '*/10 * * * *');

-- Read back:
--   select pg_size_pretty(pg_total_relation_size('net._http_response')),
--          pg_size_pretty(pg_total_relation_size('cron.job_run_details'));
--   select jobname, schedule, active from cron.job order by jobname;

-- =====================================================================
-- 5) Orphaned files in Storage (inventory 13 Dec, after the audit's own
--    test data was removed). Delete them in the dashboard (Storage → bucket →
--    select → Delete): direct DELETEs on storage.objects are blocked by the
--    protect_delete trigger, and the files themselves must go too.
--
--   vehicle-photos (PUBLIC bucket — readable by anyone with the URL):
--     documents/292094c2-ddf3-4005-becd-a14388533a23/   3 files, 9 Nov 2026
--         registration-type photos (seller data) of a car that no longer exists
--     photos/292094c2-ddf3-4005-becd-a14388533a23/     30 files, 9 Nov 2026
--         uploaded by an admin account; no vehicle references them
--   kyc-documents (private) — identity documents of accounts that no longer exist:
--     14f22184-da50-4a01-bb12-29760e784785/             1 file, 20 Jun 2026
--     a09c7de8-f146-4fed-8653-826489af5d0b/             2 files, 20 Jun 2026
--     (decide together with the KYC retention question: the privacy policy says
--      KYC is kept 5 years after the last transaction, but account deletion
--      removes the KYC rows and leaves these files behind)
--   payment-proofs (private) — invoices no longer exist:
--     977d42cd-c392-4399-91f3-1339efefba71/             1 file, 16 Jun 2026
--     f2acb741-b5c5-415c-b7d0-befb6daa4e1c/             1 file,  9 Jun 2026
--
-- Read back: select bucket_id, count(*) from storage.objects group by 1;
