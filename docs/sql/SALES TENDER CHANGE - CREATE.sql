-- =====================================================================
-- SALES TENDER CHANGE - CREATE
-- 1) Sales import: an invoice changed in iTrade from cash to credit (or back) is now replaced
--    on re-import, like an invoice whose items, qty or amount changed (tender added to the check).
-- 2) MGAZ-CR-039858 (ASIN, 26-Nov-2026, AL MADINA HYPERMARKET 4) changed to Credit as in iTrade.
-- Revert: SALES TENDER CHANGE - REVERT.sql
-- =====================================================================
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.import_sales(bigint,jsonb,boolean)'::regprocedure);
  if position('coalesce(tender_type,'''')' in d) > 0 then raise notice 'already installed';
  else
    n := replace(d, 'round(coalesce(net_incl_vat,0),2)::text, '','' order by ord)',
                    'round(coalesce(net_incl_vat,0),2)::text || '':'' || coalesce(tender_type,''''), '','' order by ord)');
    if n = d then raise exception 'file check not found'; end if; d := n;
    n := replace(d, 'round(coalesce(net_incl_vat,0),2)::text, '','' order by line_no)',
                    'round(coalesce(net_incl_vat,0),2)::text || '':'' || coalesce(tender_type,''''), '','' order by line_no)');
    if n = d then raise exception 'system check not found'; end if; d := n;
    execute d;
  end if;
end $$;

update public.sales_lines set tender_type = 'Credit'
 where branch_id = 1 and invoice_no = 'MGAZ-CR-039858' and tender_type = 'Cash';
