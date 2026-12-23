-- DELETE BILL UNDO - REVERT: back to the exact-match removal
do $$ declare d text;
begin
  d := pg_get_functiondef('public.app_delete(bigint,date,text,text,boolean)'::regprocedure);
  d := replace(d, 'delete from public.sales_deletes where branch_id = p_branch and public.inv_key(invoice) = public.inv_key(v_inv);   -- 003837 = 3837',
                  'delete from public.sales_deletes where branch_id = p_branch and invoice = v_inv;');
  execute d;
end $$;
notify pgrst, 'reload schema';
