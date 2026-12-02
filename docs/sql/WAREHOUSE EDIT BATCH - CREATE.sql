-- =====================================================================
-- WAREHOUSE EDIT BATCH - CREATE
-- A batch that is still open (no return yet) can be corrected: change the qty of any issued line
-- (original or additional issue) or remove a line (qty 0). At least one issue line must stay.
-- Every change is logged in wh_issue_edits (old qty, new qty, supervisor on duty, user, time).
-- p_lines: [{ "id": <wh_lines.id>, "qty": <new qty, 0 = remove> }]  — lines not listed are unchanged.
-- Revert: WAREHOUSE EDIT BATCH - REVERT.sql
-- =====================================================================
create table if not exists public.wh_issue_edits (
  id bigserial primary key, batch_id bigint not null, line_id bigint not null, item_id bigint, issue_no smallint,
  old_qty numeric, new_qty numeric, duty_staff_id bigint, edited_by uuid default auth.uid(), edited_at timestamptz not null default now());
alter table public.wh_issue_edits enable row level security;

create or replace function public.wh_issue_edit(p_batch bigint, p_duty bigint, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b public.wh_batches; v_eggs numeric; v_n int;
begin
  select * into b from public.wh_batches where id = p_batch for update;
  if not found then raise exception 'Batch not found'; end if;
  perform public.wh_check_duty(p_duty, b.branch_id);
  if b.status <> 'ISSUED' then raise exception '% is already % — a batch can be edited only before the return.', b.batch_no, lower(b.status); end if;

  drop table if exists t_e;
  create temp table t_e on commit drop as
  select (x->>'id')::bigint id, greatest(round(coalesce((x->>'qty')::numeric,0)),0) qty from jsonb_array_elements(coalesce(p_lines,'[]')) x;
  if exists (select 1 from t_e t left join public.wh_lines l on l.id = t.id and l.batch_id = b.id and l.slip = 'I1' and l.line_type like 'ISSUE%' where l.id is null) then
    raise exception 'A line is not an issue line of %', b.batch_no; end if;
  if not exists (select 1 from public.wh_lines l where l.batch_id = b.id and l.slip = 'I1' and l.line_type like 'ISSUE%'
                  and coalesce((select t.qty from t_e t where t.id = l.id), l.qty) > 0) then
    raise exception 'At least one issue line must stay in the batch.'; end if;

  insert into public.wh_issue_edits (batch_id, line_id, item_id, issue_no, old_qty, new_qty, duty_staff_id)
  select b.id, l.id, l.item_id, l.issue_no, l.qty, t.qty, p_duty from t_e t join public.wh_lines l on l.id = t.id where l.qty is distinct from t.qty;
  get diagnostics v_n = row_count;

  delete from public.wh_lines l using t_e t where l.id = t.id and t.qty = 0;
  update public.wh_lines l set qty = t.qty,
         egg_pcs = case when l.line_type = 'ISSUE RAW' then t.qty
                        when l.line_type = 'ISSUE FG' then t.qty * coalesce((select f.pcs_per_pack from public.items f where f.id = l.item_id),0)
                        else 0 end
    from t_e t where l.id = t.id and t.qty > 0 and l.qty is distinct from t.qty;

  select coalesce(sum(egg_pcs),0) into v_eggs from public.wh_lines where batch_id = b.id and slip = 'I1';
  update public.wh_batches set issued_egg_pcs = v_eggs, updated_at = now(), updated_by = auth.uid() where id = b.id;
  return jsonb_build_object('batch_id', b.id, 'batch_no', b.batch_no, 'changed', v_n, 'issued_egg_pcs', v_eggs);
end $$;
revoke all on function public.wh_issue_edit(bigint, bigint, jsonb) from public, anon;
grant execute on function public.wh_issue_edit(bigint, bigint, jsonb) to authenticated;
notify pgrst, 'reload schema';
