-- =====================================================================
-- STOCK COUNT PURGE PENDING - CREATE
-- A stock count batch that was never posted (status not POSTED) is deleted
-- 7 days after its count date. Runs every night at 01:05 Dubai time.
-- Before deleting, the batch and its lines are copied to backup tables.
-- A batch that has a recount batch under it is never deleted.
-- Revert: STOCK COUNT PURGE PENDING - REVERT.sql
-- =====================================================================
create extension if not exists pg_cron;

create table if not exists public.sc_batches_purged as select b.*, now() as purged_at from public.sc_batches b where false;
create table if not exists public.sc_lines_purged  as select l.*, now() as purged_at from public.sc_lines l where false;
create table if not exists public.sc_system_purged as select s.*, now() as purged_at from public.sc_system s where false;
alter table public.sc_batches_purged enable row level security;
alter table public.sc_lines_purged  enable row level security;
alter table public.sc_system_purged enable row level security;

create or replace function public.sc_purge_pending()
returns int language plpgsql security definer set search_path = public as $$
declare v_ids bigint[]; n int := 0;
begin
  select coalesce(array_agg(b.id), '{}') into v_ids from public.sc_batches b
   where b.status <> 'POSTED' and b.count_date < (now() at time zone 'Asia/Dubai')::date - 7
     and not exists (select 1 from public.sc_batches c where c.parent_id = b.id);
  if cardinality(v_ids) = 0 then return 0; end if;
  insert into public.sc_lines_purged  select l.*, now() from public.sc_lines  l where l.batch_id = any(v_ids);
  insert into public.sc_system_purged select s.*, now() from public.sc_system s where s.batch_id = any(v_ids);
  insert into public.sc_batches_purged select b.*, now() from public.sc_batches b where b.id = any(v_ids);
  delete from public.sc_batches where id = any(v_ids);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.sc_purge_pending() from public, anon, authenticated;

select cron.schedule('sc-purge-pending', '5 21 * * *', 'select public.sc_purge_pending()');
