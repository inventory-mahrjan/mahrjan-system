-- EMAIL VISIT VAN BILLS - REVERT: mail_daily back to how it was just before (from mail_daily_backup)
do $$ declare d text; begin
  select def into d from public.mail_daily_backup where tag = 'before VISIT VAN BILLS';
  if d is null then raise exception 'backup not found'; end if;
  execute d;
end $$;
drop function if exists public.visit_line_ok(text, bigint);
