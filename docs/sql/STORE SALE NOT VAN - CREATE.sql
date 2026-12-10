-- =====================================================================
-- STORE SALE NOT VAN - CREATE (10-Dec-2026)
-- A bill is the salesman's VAN sale only when his own I Trade user made it.
-- A bill made by any other user (store: RAHEES, JABIR, SANTHOSH ...) with the salesman selected is a STORE sale:
--   - counted for the salesman in Qty by salesman, Daily sales qty and Monthly qty (commission)
--   - not linked to his van day: not in Return sold, daily dashboard, short & excess, van day cash, loading sheet, salesman summary
-- This file changes NEW imports and new van days only. Bills already linked to van days are not touched here.
-- Revert: STORE SALE NOT VAN - REVERT.sql
-- =====================================================================
create or replace function public.is_own_user(p_user text, p_salesman bigint)
returns boolean language sql stable security definer set search_path = public as $f$
  select coalesce(trim(p_user), '') = ''
      or exists (select 1 from public.staff st where st.id = p_salesman
                   and (upper(trim(p_user)) in (upper(st.name), upper(coalesce(st.itrade_name, '')), upper(coalesce(st.erp_user, '')))
                        or upper(trim(p_user)) like upper(st.name) || ' %')) $f$;
grant execute on function public.is_own_user(text, bigint) to authenticated;

do $$ declare d text; a text; b text; i int; j int;
begin
  -- 1. import: van day only for the salesman's own bills
  d := pg_get_functiondef('public.import_sales(bigint,jsonb,boolean)'::regprocedure);
  a := 'left join public.van_day d   on d.salesman_id = s.id and d.business_date = t.tran_date';
  if position('is_own_user' in d) = 0 then
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'import_sales text not as expected - nothing changed'; end if;
    insert into public.mail_daily_backup (tag, def) values ('before STORE SALE NOT VAN import_sales', d) on conflict (tag) do nothing;
    execute replace(d, a, a || ' and public.is_own_user(t.itrade_user, s.id)');
  end if;
  -- 2. van day created after the import: link only the salesman's own bills
  d := pg_get_functiondef('public.link_day_sales()'::regprocedure);
  a := 'and van_day_id is null;';
  if position('is_own_user' in d) = 0 then
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'link_day_sales text not as expected - nothing changed'; end if;
    insert into public.mail_daily_backup (tag, def) values ('before STORE SALE NOT VAN link_day_sales', d) on conflict (tag) do nothing;
    execute replace(d, a, 'and van_day_id is null and public.is_own_user(itrade_user, salesman_id);');
  end if;
  -- 3. Daily sales qty email: store bills count for the salesman (commission), like Qty by salesman and MTD
  d := pg_get_functiondef('public.mail_daily(text,date)'::regprocedure);
  a := 'sl as (select * from sl0 where own_sid is not null)';
  b := 'sl as (select * from sl0 where salesman_id is not null)';
  i := position('SALES_QTY'' then' in d);
  j := i + position('elsif rep' in substr(d, i + 10)) + 9;          -- end of the SALES_QTY part only
  if i > 0 and j > i and position(a in substr(d, i, j - i)) > 0 then
    if (length(substr(d, i, j - i)) - length(replace(substr(d, i, j - i), a, ''))) / length(a) <> 1 then raise exception 'mail_daily text not as expected - nothing changed'; end if;
    insert into public.mail_daily_backup (tag, def) values ('before STORE SALE NOT VAN mail_daily', d) on conflict (tag) do nothing;
    execute substr(d, 1, i - 1) || replace(substr(d, i, j - i), a, b) || substr(d, j);
  end if;
end $$;
