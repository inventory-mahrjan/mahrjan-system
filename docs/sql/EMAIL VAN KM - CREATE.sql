-- =====================================================================
-- EMAIL VAN KM - CREATE
-- New 11:00 email VAN_KM replaces VAN_LOAD (van load & boarded qty is no longer needed):
-- for each van loaded today: vehicle, its last unloading (date, time, km), today's load time and km,
-- Sent once every van that loaded on the last working day has loaded today, or at 09:00 at the latest.
-- KM after unloading (= load km - last unload km of the same vehicle), and a note only when the vehicle
-- is missing or the same vehicle is on another salesman today. Whoever had VAN_LOAD ticked now has VAN_KM.
-- Revert: EMAIL VAN KM - REVERT.sql
-- =====================================================================
create or replace function public.mail_vankm(p_date date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare units jsonb := '[]'; b record; rows jsonb; g_n int := 0; g_r int := 0; v_exp int; v_prev date;
begin
  if public.my_role() not in ('ADMIN','VIEWER') then raise exception 'Not allowed'; end if;
  for b in select id, name from public.branches order by id loop
    with x as (
      select st.name sm, d.van_id, coalesce(vn.van_no,'') van, to_char(d.load_time,'HH24:MI') lt, d.start_km sk, p.business_date pd, to_char(p.unload_time,'HH24:MI') ut, p.end_km ek, ps.name psm,
             (select s2.name from public.van_day o join public.staff s2 on s2.id = o.salesman_id where o.van_id = d.van_id and o.business_date = d.business_date and o.id <> d.id order by o.load_time limit 1) other
        from public.van_day d join public.staff st on st.id = d.salesman_id left join public.vans vn on vn.id = d.van_id
        left join lateral (select * from public.van_day q where q.van_id = d.van_id and q.business_date < d.business_date and q.end_km is not null order by q.business_date desc, q.id desc limit 1) p on d.van_id is not null
        left join public.staff ps on ps.id = p.salesman_id
       where d.branch_id = b.id and d.business_date = p_date)
    select coalesce(jsonb_agg(jsonb_build_array(sm, van, case when pd is null then '' else to_char(pd,'DD-Mon') || ' ' || coalesce(ut,'') end, ek, lt, sk,
             case when van_id is null or (other is not null and psm is distinct from sm) or ek is null or sk is null then null else sk - ek end,
             case when van_id is null then 'vehicle not entered' when other is not null and psm is distinct from sm then 'same vehicle as ' || other || ' today — check the vehicle' else '' end) order by sm), '[]')
      into rows from x;
    if jsonb_array_length(rows) > 0 then
      units := units || jsonb_build_array(jsonb_build_object('unit', b.name, 'branch_id', b.id, 'rows', rows));
      g_n := g_n + jsonb_array_length(rows);
      select g_r + count(*) into g_r from jsonb_array_elements(rows) r where (r->>6)::numeric > 15;
    end if;
  end loop;
  select max(business_date) into v_prev from public.van_day where business_date < p_date;
  select count(distinct salesman_id) into v_exp from public.van_day where business_date = v_prev;   -- vans expected today = salesmen who loaded on the last working day
  return jsonb_build_object('date', p_date, 'units', units, 'summary', jsonb_build_object('vans', g_n, 'over15', g_r, 'expected', coalesce(v_exp, 0)));
end $$;
revoke all on function public.mail_vankm(date) from public, anon;
grant execute on function public.mail_vankm(date) to authenticated;

update public.email_recipients set reports = array_append(array_remove(reports, 'VAN_LOAD'), 'VAN_KM')
 where 'VAN_LOAD' = any(reports) and not ('VAN_KM' = any(reports));
