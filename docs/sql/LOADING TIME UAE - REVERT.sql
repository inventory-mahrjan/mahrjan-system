-- LOADING TIME UAE - REVERT: functions back to the server clock; van day times back from the backup
do $$
declare f text; d text;
begin
  foreach f in array array['post_loading','post_return'] loop
    select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = f;
    execute replace(d, '(now() at time zone ''Asia/Dubai'')::time', 'localtime');
  end loop;
end $$;
update public.van_day v set load_time = b.load_time, unload_time = b.unload_time from public.van_day_time_backup b where b.id = v.id;
drop table public.van_day_time_backup;
