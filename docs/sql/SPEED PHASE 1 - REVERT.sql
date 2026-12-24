-- SPEED PHASE 1 - REVERT
-- Drops the new indexes and puts the 8 access rules back exactly as saved before the change.
begin;
drop index if exists public.sales_lines_item_idx, public.sales_lines_salesman_idx, public.loading_lines_item_idx, public.return_lines_item_idx,
  public.requirement_lines_item_idx, public.requirement_lines_branch_idx, public.van_day_branch_idx, public.van_day_route_idx, public.van_day_van_idx,
  public.customer_assignment_salesman_idx, public.customer_assignment_route_idx;
do $$ declare p record; s text;
begin
  for p in select distinct on (tablename, policyname) * from public.zz_policy_backup where tag = 'SPEED1' order by tablename, policyname, saved_at
  loop
    s := format('alter policy %I on public.%I', p.policyname, p.tablename);
    if p.qual is not null then s := s || format(' using (%s)', p.qual); end if;
    if p.with_check is not null then s := s || format(' with check (%s)', p.with_check); end if;
    execute s;
  end loop;
end $$;
notify pgrst, 'reload schema';
commit;
