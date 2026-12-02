-- =====================================================================
-- LOADING TIME UAE - CREATE
-- The PDT loading / unloading time was stamped with the server clock (UTC), 4 hours behind UAE.
-- 1) post_loading and post_return now stamp UAE time.
-- 2) Van days posted from the PDT (load_time = the UTC time the van day was created) get +4 hours
--    on loading and unloading time. Old-system days and times typed in the portal are not touched.
--    A backup of the old times is kept in van_day_time_backup for the revert.
-- Revert: LOADING TIME UAE - REVERT.sql
-- =====================================================================
do $$
declare f text; d text; n text;
begin
  foreach f in array array['post_loading','post_return'] loop
    select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = f;
    if position('localtime' in d) = 0 then raise notice '% already done', f; continue; end if;
    n := replace(d, 'localtime', '(now() at time zone ''Asia/Dubai'')::time');
    execute n;
  end loop;
end $$;

create table if not exists public.van_day_time_backup as
  select id, load_time, unload_time, now() as saved_at from public.van_day where false;
alter table public.van_day_time_backup enable row level security;

with fix as (
  select id from public.van_day
   where load_time is not null
     and abs(extract(epoch from (load_time - (created_at at time zone 'UTC')::time))) < 180
     and id not in (select id from public.van_day_time_backup)),
bk as (insert into public.van_day_time_backup (id, load_time, unload_time, saved_at)
       select v.id, v.load_time, v.unload_time, now() from public.van_day v join fix using (id) returning id)
update public.van_day v set load_time = v.load_time + interval '4 hours',
                            unload_time = v.unload_time + interval '4 hours'
  from bk where v.id = bk.id;
