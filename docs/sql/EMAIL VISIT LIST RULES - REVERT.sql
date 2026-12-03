-- EMAIL VISIT LIST RULES - REVERT: mail_daily back to how it was before (from mail_daily_backup)
do $$ declare d text; begin
  select def into d from public.mail_daily_backup where tag = 'before VISIT LIST RULES';
  if d is null then raise exception 'backup not found'; end if;
  execute d;
end $$;
