-- WAREHOUSE EDIT BATCH - REVERT (the edits already made stay; only the edit function and its log go)
drop function if exists public.wh_issue_edit(bigint, bigint, jsonb);
drop table if exists public.wh_issue_edits;
notify pgrst, 'reload schema';
