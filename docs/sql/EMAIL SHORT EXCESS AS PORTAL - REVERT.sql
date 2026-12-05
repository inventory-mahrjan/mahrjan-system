-- EMAIL SHORT EXCESS AS PORTAL - REVERT: mail_data back to just before
do $$ declare d text; begin
  select def into d from public.mail_daily_backup where tag = 'before SE AS PORTAL';
  if d is null then raise exception 'backup not found'; end if;
  execute d;
end $$;
