-- WAREHOUSE CLEAR TO 30 NOV - REVERT: puts the removed batches and lines back from the backup
insert into public.wh_batches select * from public.wh_batches_bk_30nov where id not in (select id from public.wh_batches);
insert into public.wh_lines   select * from public.wh_lines_bk_30nov   where id not in (select id from public.wh_lines);
drop table public.wh_lines_bk_30nov;
drop table public.wh_batches_bk_30nov;
