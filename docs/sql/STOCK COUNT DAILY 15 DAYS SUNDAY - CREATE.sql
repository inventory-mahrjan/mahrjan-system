-- STOCK COUNT DAILY 15 DAYS SUNDAY - CREATE (12-Dec-2026)
-- The 15-day delete of daily count batches no longer runs when a batch is created;
-- it runs every Sunday at 20:00 Dubai time (16:00 UTC) instead. Weekly counts are kept.
drop trigger if exists trg_sc_purge_daily on public.sc_batches;
select cron.schedule('sc-purge-daily', '0 16 * * 0', 'select public.sc_purge_daily(15)');
