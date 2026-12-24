-- REPACKING - REVERT (removes the repacking tables and functions; repack entries are lost)
begin;
drop function if exists public.wh_repack_delete(bigint, text);
drop function if exists public.wh_repack_save(bigint, bigint, bigint, bigint[], jsonb);
drop table if exists public.wh_repack_lines;
drop table if exists public.wh_repack;
notify pgrst, 'reload schema';
commit;
