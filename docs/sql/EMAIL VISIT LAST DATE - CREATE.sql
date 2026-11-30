-- EMAIL VISIT LAST DATE - CREATE
-- Customer visit email: customers not billed since the move to the new system (sales in it start 2-Nov-2026) showed no
-- last visit date. Their last visit now comes from the visit status of 4-Nov-2026 (customer_visit_base) when that is later
-- than any bill in the system.
do $$ declare d text; begin
  d := pg_get_functiondef('public.mail_daily(text,date)'::regprocedure);
  if position('customer_visit_base vb' in d) = 0 then
    d := replace(d, 'cust.*, lb.last,',
      'cust.*, greatest(lb.last, (select vb.last_visit from public.customer_visit_base vb where vb.customer_id = cust.cid and vb.last_visit <= d)) last,');
    if position('customer_visit_base vb' in d) = 0 then raise exception 'mail_daily text not as expected - nothing changed'; end if;
    execute d;
  end if;
end $$;
