-- STORE SALE NOT VAN - REVERT: functions back to how they were just before
do $$ declare d text; begin
  for d in select def from public.mail_daily_backup where tag in ('before STORE SALE NOT VAN import_sales','before STORE SALE NOT VAN link_day_sales','before STORE SALE NOT VAN mail_daily') loop
    execute d;
  end loop;
end $$;
drop function if exists public.is_own_user(text, bigint);
