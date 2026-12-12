-- STOCK COUNT DAILY 15 DAYS SUNDAY - REVERT
-- Back to: delete runs every time a new batch is created.
select cron.unschedule('sc-purge-daily');
drop trigger if exists trg_sc_purge_daily on public.sc_batches;
create trigger trg_sc_purge_daily after insert on public.sc_batches for each statement execute function public.sc_purge_daily_trg();
