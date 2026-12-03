-- =====================================================================
-- EMAIL VISIT LAST BILLED OWNER - CREATE  (customer visit email, VISIT part of mail_daily only)
-- Each customer is on ONE salesman's list: the salesman who billed it last (sale or sales return, up to the
-- report date). A customer not billed in the system yet stays with the salesman it is assigned to.
-- Walk-in "cash customer" always stays with its assigned salesman. Replaces the earlier "add to every salesman
-- who billed" rule. Customer master is not changed.
-- Revert: EMAIL VISIT LAST BILLED OWNER - REVERT.sql (back to how it was just before this change)
-- =====================================================================
do $$ declare d text; i int; j int; v_new text;
begin
  d := pg_get_functiondef('public.mail_daily(text,date)'::regprocedure);
  if position('lbo.salesman_id' in d) > 0 then raise notice 'already done'; return; end if;
  insert into public.mail_daily_backup (tag, def) values ('before LAST BILLED OWNER', d) on conflict (tag) do nothing;
  i := position('with cust as (' in d);
  j := position('s30 as (' in d);
  if i = 0 or j = 0 or j < i then raise exception 'VISIT text not as expected - nothing changed'; end if;
  v_new := 'with cust as (select case when c.name ~* ''^\s*cash\s*customer'' then a.salesman_id else coalesce(lbo.salesman_id, a.salesman_id) end salesman_id,
                            c.id cid, c.itrade_code head, c.name
                       from public.customers c
                       left join lateral (select x.salesman_id from public.customer_assignment x where x.customer_id = c.id and x.to_date is null order by x.id desc limit 1) a on true
                       left join lateral (select sl.salesman_id from public.sales_lines sl where sl.customer_id = c.id and sl.branch_id = b.id and sl.tran_type in (''CR'',''SR'')
                                            and not sl.cancelled and sl.tran_date <= d and sl.salesman_id is not null order by sl.tran_date desc, sl.id desc limit 1) lbo on true
                      where c.branch_id = b.id and c.active
                        and (case when c.name ~* ''^\s*cash\s*customer'' then a.salesman_id else coalesce(lbo.salesman_id, a.salesman_id) end) is not null),
      ';
  execute substr(d, 1, i - 1) || v_new || substr(d, j);
end $$;
