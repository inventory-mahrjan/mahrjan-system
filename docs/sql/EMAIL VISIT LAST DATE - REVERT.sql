-- EMAIL VISIT LAST DATE - REVERT
do $$ declare d text; begin
  d := pg_get_functiondef('public.mail_daily(text,date)'::regprocedure);
  d := replace(d, 'cust.*, greatest(lb.last, (select vb.last_visit from public.customer_visit_base vb where vb.customer_id = cust.cid and vb.last_visit <= d)) last,', 'cust.*, lb.last,');
  execute d;
end $$;
