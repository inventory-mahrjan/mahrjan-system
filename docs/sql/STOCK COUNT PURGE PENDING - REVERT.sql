-- STOCK COUNT PURGE PENDING - REVERT
-- Stops the nightly job and removes the function. Purged batches stay in the backup tables;
-- to bring one back, insert it from sc_batches_purged / sc_lines_purged / sc_system_purged.
select cron.unschedule('sc-purge-pending');
drop function if exists public.sc_purge_pending();
