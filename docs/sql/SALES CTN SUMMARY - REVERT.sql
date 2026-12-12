-- SALES CTN SUMMARY - REVERT
drop function if exists public.ctn_summary(date, date);
drop function if exists public.line_ctn(bigint, numeric, numeric);
drop function if exists public.salesman_target_save(date, jsonb);
drop table if exists public.salesman_target;
