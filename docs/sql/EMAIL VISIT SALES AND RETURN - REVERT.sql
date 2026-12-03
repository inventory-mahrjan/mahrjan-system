-- EMAIL VISIT SALES AND RETURN - REVERT: visit = sales (CR) invoice only
do $$ declare d text; i int; begin
  d := pg_get_functiondef('public.mail_daily(text,date)'::regprocedure);
  i := position('VISIT'' then' in d);
  execute substr(d, 1, i - 1) || replace(substr(d, i), 'tran_type in (''CR'',''SR'')', 'tran_type = ''CR''');
end $$;
