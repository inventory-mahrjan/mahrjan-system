-- =====================================================================
-- WAREHOUSE CLEAR TO 30 NOV - CREATE
-- Removes every production and cleaning batch (issue + return) with work date up to 30-Nov-2026,
-- both branches. Batches and lines are copied to backup tables first.
-- Revert: WAREHOUSE CLEAR TO 30 NOV - REVERT.sql
-- =====================================================================
create table if not exists public.wh_batches_bk_30nov as select * from public.wh_batches where false;
create table if not exists public.wh_lines_bk_30nov   as select * from public.wh_lines   where false;
alter table public.wh_batches_bk_30nov enable row level security;
alter table public.wh_lines_bk_30nov   enable row level security;

insert into public.wh_batches_bk_30nov select * from public.wh_batches
 where work_date <= '2026-11-30' and id not in (select id from public.wh_batches_bk_30nov);
insert into public.wh_lines_bk_30nov select * from public.wh_lines
 where batch_id in (select id from public.wh_batches where work_date <= '2026-11-30') and id not in (select id from public.wh_lines_bk_30nov);

delete from public.wh_lines   where batch_id in (select id from public.wh_batches where work_date <= '2026-11-30');
delete from public.wh_batches where work_date <= '2026-11-30';
