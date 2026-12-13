-- Daily purge of KYC records/files whose 5-year retention after account
-- deletion has ended (public.kyc_retained, migration 041). Runs the
-- purge-kyc-retention Edge Function, which removes the files through the
-- Storage API and then the record. The secret is read from Vault at run time
-- (never put the value in cron.job). Applied 2026-12-13.
select cron.schedule(
  'purge-kyc-retention',
  '41 3 * * *',
  $$
  select net.http_post(
    url := 'https://klettmjnnttajdyajafn.functions.supabase.co/purge-kyc-retention',
    headers := jsonb_build_object('x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'))
  );
  $$
);
