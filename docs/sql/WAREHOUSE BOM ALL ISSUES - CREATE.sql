-- =====================================================================
-- WAREHOUSE BOM ALL ISSUES - CREATE
-- Production: every item in a finished good's BOM (raw egg, tray, label) must be issued.
-- Checked by the database at the end of each save, for a new batch, add to batch and edit.
-- Topping up a finished good that is already complete in the batch can be one item.
-- Old batches are not touched; the check runs only when issue lines are saved.
-- Revert: WAREHOUSE BOM ALL ISSUES - REVERT.sql
-- =====================================================================
create or replace function public.wh_bom_check_trg()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_b bigint := new.batch_id; v_miss text;
begin
  if not exists (select 1 from public.wh_batches where id = v_b and process = 'PRODUCTION' and status = 'ISSUED') then return null; end if;
  select string_agg(distinct coalesce(m.short_name, m.name) || ' for ' || coalesce(f.short_name, f.name), ', ') into v_miss
    from (select for_item_id from public.wh_lines where batch_id = v_b and line_type like 'ISSUE%' and for_item_id is not null group by 1 having sum(qty) > 0) x
    join public.item_recipe r on r.fg_item_id = x.for_item_id and r.active
    join public.items m on m.id = r.raw_item_id
    join public.items f on f.id = x.for_item_id
   where coalesce((select sum(l.qty) from public.wh_lines l where l.batch_id = v_b and l.line_type like 'ISSUE%' and l.for_item_id = x.for_item_id and l.item_id = r.raw_item_id), 0) <= 0;
  if v_miss is not null then raise exception 'Not issued: % — every item in the BOM must be issued.', v_miss; end if;
  return null;
end $$;
revoke all on function public.wh_bom_check_trg() from public, anon;

drop trigger if exists wh_lines_bom_check on public.wh_lines;
create constraint trigger wh_lines_bom_check after insert or update on public.wh_lines
  deferrable initially deferred for each row when (new.line_type like 'ISSUE%')
  execute function public.wh_bom_check_trg();
