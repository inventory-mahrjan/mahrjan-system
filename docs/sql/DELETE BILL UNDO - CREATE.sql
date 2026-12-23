-- DELETE BILL UNDO - CREATE
-- Office entry › Delete bill › Undo did not restore a bill whose delete-list entry is written without the zeros
-- (list "MGT-SR-3837", bill "MGT-SR-003837"): app_delete removed the list entry only on an exact match.
-- Now the entry is removed when the invoice key matches (same rule the delete itself uses), so Undo works.
do $$ declare d text;
begin
  d := pg_get_functiondef('public.app_delete(bigint,date,text,text,boolean)'::regprocedure);
  if position('delete from public.sales_deletes where branch_id = p_branch and invoice = v_inv;' in d) = 0 then raise exception 'app_delete: expected line not found'; end if;
  d := replace(d, 'delete from public.sales_deletes where branch_id = p_branch and invoice = v_inv;',
                  'delete from public.sales_deletes where branch_id = p_branch and public.inv_key(invoice) = public.inv_key(v_inv);   -- 003837 = 3837');
  execute d;
end $$;
notify pgrst, 'reload schema';
