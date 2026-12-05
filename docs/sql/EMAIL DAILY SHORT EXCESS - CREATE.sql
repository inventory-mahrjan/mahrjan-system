-- =====================================================================
-- EMAIL DAILY SHORT EXCESS - CREATE
-- New daily email DAILY_SE: short & excess of the work day, salesman-wise, only the item lines with a
-- short or excess (load, sale, GRV, good, damage, expiry, waste, FOC, total return, excess, short).
-- Same calculation as Reports > Short & excess and the weekly email (raw egg left out, a van's sale =
-- invoices of the salesman's own I Trade user, value = day price excl. VAT, else 14-day average).
-- Sent with the customer visit email (20:30 – 01:00). Recipient added: MUSTHAFFIR only.
-- Revert: EMAIL DAILY SHORT EXCESS - REVERT.sql
-- =====================================================================
create or replace function public.mail_variation(p_date date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare units jsonb := '[]'; b record; men jsonb; g_s numeric := 0; g_e numeric := 0; g_v numeric := 0; g_n int := 0;
begin
  if public.my_role() not in ('ADMIN','VIEWER') then raise exception 'Not allowed'; end if;
  for b in select id, name from public.branches order by id loop
    with x as (
      select st.name sm, coalesce(vn.van_no,'') van, coalesce(i.short_name, i.name) it, i.display_order io, v.load, us.sale, us.grv, v.good, v.damage, v.expiry, v.waste, v.foc, v.total_return tr,
             round(v.total_return - (v.load - us.sale + us.grv), 3) df, coalesce(dp.r, ap.r, 0) r
        from public.v_van_day_items v join public.van_day d on d.id = v.van_day_id join public.staff st on st.id = d.salesman_id
        join public.items i on i.id = v.item_id left join public.vans vn on vn.id = d.van_id
        left join lateral (select coalesce(sum(case when l.tran_type = 'CR' then l.qty_base else 0 end),0) sale, coalesce(sum(case when l.tran_type <> 'CR' then -l.qty_base else 0 end),0) grv
                             from public.sales_lines l where l.van_day_id = d.id and l.item_id = v.item_id and not l.cancelled
                              and (upper(coalesce(l.itrade_user,'')) in (upper(st.name), upper(coalesce(st.itrade_name,'')), upper(coalesce(st.erp_user,''))) or upper(coalesce(l.itrade_user,'')) like upper(st.name) || ' %')) us on true
        left join lateral (select sum(l.net) / nullif(sum(l.qty),0) r from public.sales_lines l where l.branch_id = b.id and l.item_id = v.item_id and l.tran_date = p_date
                              and l.tran_type = 'CR' and not l.cancelled and l.qty > 0 and l.net > 0) dp on true
        left join lateral (select sum(l.net) / nullif(sum(l.qty),0) r from public.sales_lines l where l.branch_id = b.id and l.item_id = v.item_id and l.tran_date between p_date - 14 and p_date
                              and l.tran_type = 'CR' and not l.cancelled and l.qty > 0 and l.net > 0) ap on true
       where d.branch_id = b.id and d.business_date = p_date and i.item_type <> 'RAW_EGG'),
    y as (select * from x where df <> 0)
    select coalesce(jsonb_agg(jsonb_build_object('name', sm, 'van', van, 'short', s, 'excess', e, 'value', round(val, 2), 'lines', ln) order by sm), '[]') into men
      from (select sm, max(van) van, sum(greatest(-df,0)) s, sum(greatest(df,0)) e, sum(df * r) val,
                   jsonb_agg(jsonb_build_array(it, load, sale, grv, good, damage, expiry, waste, foc, tr, greatest(df,0), greatest(-df,0)) order by io, it) ln
              from y group by sm) z;
    if jsonb_array_length(men) > 0 then
      units := units || jsonb_build_array(jsonb_build_object('unit', b.name, 'branch_id', b.id, 'men', men));
      g_n := g_n + jsonb_array_length(men);
      select g_s + coalesce(sum((m->>'short')::numeric),0), g_e + coalesce(sum((m->>'excess')::numeric),0), g_v + coalesce(sum((m->>'value')::numeric),0) into g_s, g_e, g_v from jsonb_array_elements(men) m;
    end if;
  end loop;
  return jsonb_build_object('date', p_date, 'units', units, 'summary', jsonb_build_object('men', g_n, 'short', g_s, 'excess', g_e, 'value', round(g_v, 2)));
end $$;
revoke all on function public.mail_variation(date) from public, anon;
grant execute on function public.mail_variation(date) to authenticated;

update public.email_recipients set reports = array_append(reports, 'DAILY_SE')
 where upper(name) = 'MUSTHAFFIR' and not ('DAILY_SE' = any(reports));
