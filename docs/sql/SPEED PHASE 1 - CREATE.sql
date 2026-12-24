-- SPEED PHASE 1 - CREATE
-- 1) Indexes on linking columns that had none (faster item-wise / salesman-wise reports as data grows).
-- 2) 8 access rules (RLS) called can_view / can_edit / my_role once per ROW; now once per request
--    by wrapping the call in (SELECT ...). Same rule, same rows returned.
begin;

create index if not exists sales_lines_item_idx            on public.sales_lines (item_id);
create index if not exists sales_lines_salesman_idx        on public.sales_lines (salesman_id);
create index if not exists loading_lines_item_idx          on public.loading_lines (item_id);
create index if not exists return_lines_item_idx           on public.return_lines (item_id);
create index if not exists requirement_lines_item_idx      on public.requirement_lines (item_id);
create index if not exists requirement_lines_branch_idx    on public.requirement_lines (branch_id);
create index if not exists van_day_branch_idx              on public.van_day (branch_id);
create index if not exists van_day_route_idx               on public.van_day (route_id);
create index if not exists van_day_van_idx                 on public.van_day (van_id);
create index if not exists customer_assignment_salesman_idx on public.customer_assignment (salesman_id);
create index if not exists customer_assignment_route_idx   on public.customer_assignment (route_id);

-- original rules kept for the revert script (no access for app users)
create table if not exists public.zz_policy_backup (saved_at timestamptz default now(), tag text, tablename text, policyname text, qual text, with_check text);
alter table public.zz_policy_backup enable row level security;
revoke all on public.zz_policy_backup from anon, authenticated;
insert into public.zz_policy_backup (tag, tablename, policyname, qual, with_check)
select 'SPEED1', tablename, policyname, qual, with_check from pg_policies
 where schemaname = 'public' and (tablename, policyname) in (
   ('mail_resend','admin_read'), ('petty_cash','read_branch'), ('salesman_target','read_office'), ('sc_system_cost','read_office'),
   ('stock_counts','read_branch'), ('stock_reports','read_office'), ('wh_batches','read_branch'), ('wh_repack','read_branch'));

do $$ declare p record; q text; w text; s text;
begin
  for p in select tablename, policyname, qual, with_check from pg_policies
            where schemaname = 'public' and (tablename, policyname) in (
              ('mail_resend','admin_read'), ('petty_cash','read_branch'), ('salesman_target','read_office'), ('sc_system_cost','read_office'),
              ('stock_counts','read_branch'), ('stock_reports','read_office'), ('wh_batches','read_branch'), ('wh_repack','read_branch'))
  loop
    q := regexp_replace(p.qual,       '(?<!SELECT )\m(can_view|can_edit|my_role)\(([^()]*)\)', '(SELECT \1(\2))', 'g');
    w := regexp_replace(p.with_check, '(?<!SELECT )\m(can_view|can_edit|my_role)\(([^()]*)\)', '(SELECT \1(\2))', 'g');
    s := format('alter policy %I on public.%I', p.policyname, p.tablename);
    if q is not null then s := s || format(' using (%s)', q); end if;
    if w is not null then s := s || format(' with check (%s)', w); end if;
    execute s;
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
