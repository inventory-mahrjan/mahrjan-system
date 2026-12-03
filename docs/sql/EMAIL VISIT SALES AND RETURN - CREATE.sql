-- EMAIL VISIT SALES AND RETURN - CREATE
-- Customer visit email: a visit is now a SALES (CR) or a SALES RETURN (SR) invoice to the customer
-- (served today, last visit date, visits in the last 30 days). Only the VISIT part of mail_daily changes.
-- Revert: EMAIL VISIT SALES AND RETURN - REVERT.sql
do $$ declare d text; i int; pre text; blk text; begin
  d := pg_get_functiondef('public.mail_daily(text,date)'::regprocedure);
  i := position('VISIT'' then' in d);
  if i = 0 then raise exception 'VISIT part not found - nothing changed'; end if;
  pre := substr(d, 1, i - 1); blk := substr(d, i);
  if position('tran_type in (''CR'',''SR'')' in blk) > 0 then raise notice 'already done'; return; end if;
  if (length(blk) - length(replace(blk, 'tran_type = ''CR''', ''))) / 16 <> 2 then raise exception 'VISIT text not as expected - nothing changed'; end if;
  execute pre || replace(blk, 'tran_type = ''CR''', 'tran_type in (''CR'',''SR'')');
end $$;
