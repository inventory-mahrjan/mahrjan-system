-- STOCK COUNT ITRADE COST - CREATE (12-Dec-2026)
-- Keeps the Cost column of the uploaded I Trade stock report with the batch, for the Comparison tab (VAR VAL = VAR QTY x Cost).
-- sc_system itself is not changed; the cost sits in its own table.
create table if not exists public.sc_system_cost (
  batch_id  bigint not null references public.sc_batches(id) on delete cascade,
  item_id   bigint not null references public.items(id),
  cost      numeric(14,4) not null,
  primary key (batch_id, item_id)
);
alter table public.sc_system_cost enable row level security;
grant select on public.sc_system_cost to authenticated;
drop policy if exists read_office on public.sc_system_cost;
create policy read_office on public.sc_system_cost for select to authenticated
  using (public.my_role() in ('ADMIN','ACCOUNTANT','VIEWER') and exists (select 1 from public.sc_batches b where b.id = batch_id));

-- p_rows = [{"item_id":1,"qty":120,"cost":3.33}] — cost is optional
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
  delete from public.sc_system_cost where batch_id = p_id;
  insert into public.sc_system_cost (batch_id, item_id, cost)
  select p_id, (x->>'item_id')::bigint, max((x->>'cost')::numeric) from jsonb_array_elements(p_rows) x
   where (x->>'item_id') is not null and nullif(x->>'cost','') is not null group by (x->>'item_id')::bigint;
  return n;
end $$;
