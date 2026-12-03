-- EMAIL VISIT EXCLUDE CUSTOMERS - REVERT: mail_daily back to just before; flag column removed
do $$ declare d text; begin
  select def into d from public.mail_daily_backup where tag = 'before VISIT EXCLUDE';
  if d is null then raise exception 'backup not found'; end if;
  execute d;
end $$;
alter table public.customers drop column if exists visit_exclude;
