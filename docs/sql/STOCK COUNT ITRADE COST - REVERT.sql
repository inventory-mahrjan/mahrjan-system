-- STOCK COUNT ITRADE COST - REVERT
create or replace function public.sc_set_system(p_id bigint, p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare b public.sc_batches; n integer;
begin
  select * into b from public.sc_batches where id = p_id;
  if b.id is null then raise exception 'Batch not found.'; end if;
  perform public.require_role(array['ADMIN','ACCOUNTANT'], b.branch_id);
  delete from public.sc_system where batch_id = p_id;
  insert into public.sc_system (batch_id, item_id, qty)
  select p_id, (x->>'item_id')::bigint, sum((x->>'qty')::numeric) from jsonb_array_elements(p_rows) x
   where (x->>'item_id') is not null group by (x->>'item_id')::bigint;
  get diagnostics n = row_count;
  return n;
end $$;
drop table if exists public.sc_system_cost;
