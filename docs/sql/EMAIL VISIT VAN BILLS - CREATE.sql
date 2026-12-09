-- =====================================================================
-- EMAIL VISIT VAN BILLS - CREATE  (customer visit email / Reports > Visit status; VISIT part of mail_daily only)
-- A visit = a sale or sales return billed by a salesman's own I Trade user.
-- A store / office bill (any other user) counts only for its finished-goods lines (item type FG);
-- store bills of raw egg or materials are not a visit (no last visit date, no visit count, no salesman owner).
-- A customer with no bill at all in the system still uses its created date (from 1-Nov) as last visit;
-- a customer billed only by store with raw egg / material no longer gets that date.
-- Sales, the customer master and every other report are not changed.
-- Revert: EMAIL VISIT VAN BILLS - REVERT.sql
-- =====================================================================
create or replace function public.visit_line_ok(p_user text, p_item bigint)
returns boolean language sql stable security definer set search_path = public as $f$
  select exists (select 1 from public.staff st where st.role = 'SALESMAN'
                   and (upper(trim(p_user)) in (upper(st.name), upper(coalesce(st.itrade_name, '')), upper(coalesce(st.erp_user, '')))
                        or upper(trim(p_user)) like upper(st.name) || ' %'))
      or exists (select 1 from public.items i where i.id = p_item and i.item_type = 'FG') $f$;
grant execute on function public.visit_line_ok(text, bigint) to authenticated;

do $$ declare d text; i int; j int; v text; n text;
  r1a text := 'and not sl.cancelled and sl.tran_date <= d and sl.salesman_id is not null';
  r2a text := 'and not cancelled and tran_date between d - 29 and d)';
  r3a text := 'and not cancelled and tran_date <= d';
  r4a text := 'from public.customers cc where cc.id = cust.cid)';
begin
  d := pg_get_functiondef('public.mail_daily(text,date)'::regprocedure);
  if position('visit_line_ok' in d) > 0 then raise notice 'already done'; return; end if;
  i := position('with cust as (' in d);
  j := position('else raise exception ''Unknown report' in d);
  if i = 0 or j = 0 or j < i then raise exception 'VISIT text not as expected - nothing changed'; end if;
  v := substr(d, i, j - i);
  if (length(v) - length(replace(v, r1a, ''))) / length(r1a) <> 1 or (length(v) - length(replace(v, r2a, ''))) / length(r2a) <> 1
     or (length(v) - length(replace(v, r3a, ''))) / length(r3a) <> 1 or (length(v) - length(replace(v, r4a, ''))) / length(r4a) <> 1
  then raise exception 'VISIT text not as expected - nothing changed'; end if;
  insert into public.mail_daily_backup (tag, def) values ('before VISIT VAN BILLS', d) on conflict (tag) do nothing;
  n := replace(v, r1a, r1a || ' and public.visit_line_ok(sl.itrade_user, sl.item_id)');
  n := replace(n, r2a, 'and not cancelled and public.visit_line_ok(itrade_user, item_id) and tran_date between d - 29 and d)');
  n := replace(n, r3a, r3a || ' and public.visit_line_ok(itrade_user, item_id)');
  n := replace(n, r4a, 'from public.customers cc where cc.id = cust.cid and not exists (select 1 from public.sales_lines z where z.customer_id = cc.id and z.tran_type in (''CR'',''SR'') and not z.cancelled))');
  execute substr(d, 1, i - 1) || n || substr(d, j);
end $$;
