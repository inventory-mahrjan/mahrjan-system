-- WAREHOUSE BOM ALL ISSUES - REVERT (removes the database BOM check on issue lines)
drop trigger if exists wh_lines_bom_check on public.wh_lines;
drop function if exists public.wh_bom_check_trg();
