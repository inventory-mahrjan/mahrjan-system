-- =====================================================================
-- EMAIL SHORT EXCESS AS PORTAL - CREATE
-- Weekly short & excess email now counts the same way as Reports > Short & excess:
--   * raw egg is left out (the email counted it in pieces)
--   * a van's sale = only invoices billed by that salesman's own I Trade user
--     (store invoices billed by another user, e.g. RAHEES / SANTHOSH, no longer show as van excess)
--   * value = that day's average selling price (excl. VAT), else the period average
-- FOC and expiry emails are not changed. Old version kept in mail_daily_backup (tag 'before SE AS PORTAL').
-- Revert: EMAIL SHORT EXCESS AS PORTAL - REVERT.sql
-- =====================================================================
do $$ declare d text; n text;
begin
  d := pg_get_functiondef('public.mail_data(text,date,date)'::regprocedure);
  if position('us.df' in d) > 0 then raise notice 'already done'; return; end if;
  insert into public.mail_daily_backup (tag, def) values ('before SE AS PORTAL', d) on conflict (tag) do nothing;
  n := replace(d, 'case rep when ''FOC'' then v.foc when ''EXPIRY'' then v.expiry else v.short end q1, case rep when ''VARIANCE'' then v.excess else 0 end q2, coalesce(rate.r,0) r',
    'case rep when ''FOC'' then v.foc when ''EXPIRY'' then v.expiry else greatest(-us.df,0) end q1, case rep when ''VARIANCE'' then greatest(us.df,0) else 0 end q2, case when rep = ''VARIANCE'' then coalesce(dp.r, ap.r, 0) else coalesce(rate.r,0) end r');
  n := replace(n, 'join public.items i on i.id = v.item_id left join rate on rate.item_id = v.item_id',
    'join public.items i on i.id = v.item_id left join rate on rate.item_id = v.item_id
              left join lateral (select round(v.total_return - (v.load - coalesce(sum(case when l.tran_type = ''CR'' then l.qty_base else 0 end),0) + coalesce(sum(case when l.tran_type <> ''CR'' then -l.qty_base else 0 end),0)), 3) df
                   from public.sales_lines l where l.van_day_id = d.id and l.item_id = v.item_id and not l.cancelled
                    and (upper(coalesce(l.itrade_user,'''')) in (upper(st.name), upper(coalesce(st.itrade_name,'''')), upper(coalesce(st.erp_user,''''))) or upper(coalesce(l.itrade_user,'''')) like upper(st.name) || '' %'')) us on true
              left join lateral (select sum(l.net) / nullif(sum(l.qty),0) r from public.sales_lines l where l.branch_id = b.id and l.item_id = v.item_id and l.tran_date = d.business_date
                    and l.tran_type = ''CR'' and not l.cancelled and l.qty > 0 and l.net > 0) dp on rep = ''VARIANCE''
              left join lateral (select sum(l.net) / nullif(sum(l.qty),0) r from public.sales_lines l where l.branch_id = b.id and l.item_id = v.item_id and l.tran_date between p_from - 14 and t
                    and l.tran_type = ''CR'' and not l.cancelled and l.qty > 0 and l.net > 0) ap on rep = ''VARIANCE''');
  n := replace(n, 'where d.branch_id = b.id and d.business_date between p_from and t)',
    'where d.branch_id = b.id and d.business_date between p_from and t and (rep <> ''VARIANCE'' or i.item_type <> ''RAW_EGG''))');
  if (length(n) - length(d)) < 900 then raise exception 'mail_data text not as expected - nothing changed'; end if;
  execute n;
end $$;
