-- SALES CTN SUMMARY - CREATE (13-Dec-2026)
-- Salesman sales summary in cartons (Normal / Promotional) with monthly targets.
-- Cartons: finished goods = net packs x eggs per pack (BOM raw egg line) / that raw egg's pcs per carton (item master);
--          raw egg = unit from rate ÷ item cost (nearest of pc / tray / carton); no cost: rate >= 100 carton, >= 5 tray, else pc; eggs / pcs per carton.
-- Counted: every bill with a salesman (Sales Executive), store bills included; not cancelled; SR / BSR negative (qty_base); broken egg left out.
-- Groups: Promotional = finished goods with segment OFFER (Day Fresh; Fatia / Mattana); Normal = other finished goods; Raw egg = all raw egg (offer raw egg too).

create table if not exists public.salesman_target (
  month       date not null,
  salesman_id bigint not null references public.staff(id),
  normal_ctn  numeric(12,2) not null default 0,
  promo_ctn   numeric(12,2) not null default 0,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  primary key (month, salesman_id)
);
alter table public.salesman_target enable row level security;
grant select on public.salesman_target to authenticated;
drop policy if exists read_office on public.salesman_target;
create policy read_office on public.salesman_target for select to authenticated using (public.my_role() in ('ADMIN','VIEWER','ACCOUNTANT'));

-- p_rows = [{"salesman_id":1,"normal":1000,"promo":700}]  — ADMIN only
create or replace function public.salesman_target_save(p_month date, p_rows jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer; m date := date_trunc('month', p_month)::date;
begin
  if public.my_role() <> 'ADMIN' then raise exception 'Not allowed'; end if;
  insert into public.salesman_target (month, salesman_id, normal_ctn, promo_ctn, updated_at, updated_by)
  select m, (x->>'salesman_id')::bigint, coalesce(nullif(x->>'normal','')::numeric,0), coalesce(nullif(x->>'promo','')::numeric,0), now(), auth.uid()
    from jsonb_array_elements(coalesce(p_rows,'[]')) x where (x->>'salesman_id') is not null
  on conflict (month, salesman_id) do update set normal_ctn = excluded.normal_ctn, promo_ctn = excluded.promo_ctn, updated_at = now(), updated_by = auth.uid();
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.salesman_target_save(date, jsonb) from public, anon;
grant execute on function public.salesman_target_save(date, jsonb) to authenticated;

-- cartons of one sales line
create or replace function public.line_ctn(p_item bigint, p_qty numeric, p_rate numeric)
returns numeric language sql stable security definer set search_path = public as $$
  select case
    when i.item_type = 'FG' then
      coalesce((select p_qty * b.per_pack / nullif(e.pcs_per_carton, 0)
                  from public.v_fg_bom b join public.items e on e.id = b.item_id
                 where b.fg_item_id = i.id and e.item_type = 'RAW_EGG' order by b.per_pack desc limit 1), 0)
    when i.item_type = 'RAW_EGG' and i.name !~* 'BROKEN' then
      -- eggs per billed unit: with an item cost, the unit (pc / tray / carton) nearest to rate ÷ cost; without a cost, the rate bands
      p_qty * (case when coalesce(i.unit_cost,0) > 0 and abs(coalesce(p_rate,0)) > 0 then
                 (select n from (values (1::numeric), (coalesce(nullif(i.pcs_per_tray,0),30)::numeric), (coalesce(nullif(i.pcs_per_carton,0),360)::numeric)) v(n)
                   order by abs(ln((abs(p_rate) / i.unit_cost) / n)) limit 1)
               when abs(coalesce(p_rate,0)) >= 100 then coalesce(nullif(i.pcs_per_carton,0),360)
               when abs(coalesce(p_rate,0)) >= 5   then coalesce(nullif(i.pcs_per_tray,0),30)
               else 1 end) / coalesce(nullif(i.pcs_per_carton,0),360)
    else 0 end
  from public.items i where i.id = p_item
$$;

create or replace function public.ctn_summary(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m date := date_trunc('month', p_to)::date; r jsonb;
begin
  if public.my_role() not in ('ADMIN','VIEWER') then raise exception 'Not allowed'; end if;
  with l as (
    select l.salesman_id, i.item_type, coalesce(i.segment,'') seg, i.name, public.line_ctn(l.item_id, l.qty_base, l.rate) c
      from public.sales_lines l join public.items i on i.id = l.item_id
     where l.tran_date between p_from and p_to and not l.cancelled and l.salesman_id is not null),
  s as (
    select salesman_id,
           sum(c) filter (where item_type = 'FG' and seg <> 'OFFER') normal,
           sum(c) filter (where item_type = 'RAW_EGG') raw,
           sum(c) filter (where item_type = 'FG' and seg = 'OFFER' and name ~* 'DAY FRESH') df,
           sum(c) filter (where item_type = 'FG' and seg = 'OFFER' and name !~* 'DAY FRESH') fm
      from l group by salesman_id)
  select jsonb_build_object('from', p_from, 'to', p_to, 'month', m,
    'days', p_to - greatest(p_from, m) + 1, 'left', (m + interval '1 month')::date - 1 - p_to,
    'rows', coalesce(jsonb_agg(jsonb_build_object(
      'name', st.name, 'unit', case when b.code ~ 'MGT' then 'AJMAN' else 'AL QUOZ' end,
      'normal', round(coalesce(s.normal,0),2), 'raw', round(coalesce(s.raw,0),2), 'df', round(coalesce(s.df,0),2), 'fm', round(coalesce(s.fm,0),2),
      't_normal', t.normal_ctn, 't_promo', t.promo_ctn)), '[]'))
    into r
    from (select salesman_id from s union select salesman_id from public.salesman_target where month = m) x
    join public.staff st on st.id = x.salesman_id
    left join public.branches b on b.id = st.branch_id
    left join s on s.salesman_id = x.salesman_id
    left join public.salesman_target t on t.month = m and t.salesman_id = x.salesman_id;
  return r;
end $$;
revoke all on function public.ctn_summary(date, date) from public, anon;
grant execute on function public.ctn_summary(date, date) to authenticated;
