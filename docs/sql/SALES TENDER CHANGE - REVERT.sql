-- SALES TENDER CHANGE - REVERT: import check back to items/qty/amount only; MGAZ-CR-039858 back to Cash
do $$
declare d text;
begin
  d := pg_get_functiondef('public.import_sales(bigint,jsonb,boolean)'::regprocedure);
  d := replace(d, ' || '':'' || coalesce(tender_type,''''), '','' order by ord)', ', '','' order by ord)');
  d := replace(d, ' || '':'' || coalesce(tender_type,''''), '','' order by line_no)', ', '','' order by line_no)');
  execute d;
end $$;

update public.sales_lines set tender_type = 'Cash'
 where branch_id = 1 and invoice_no = 'MGAZ-CR-039858' and tender_type = 'Credit';
