-- STORE SALE DETACH PAST - CREATE (10-Dec-2026)
-- Store bills (made by another iTrade user, salesman selected) already linked to van days are detached,
-- so Return / Office entry expected, van day sale and cash to hand over match the store-sale rule.
-- Every link is kept in store_sale_vd_backup first. Revert: STORE SALE DETACH PAST - REVERT.sql
create table if not exists public.store_sale_vd_backup (sales_line_id bigint primary key, van_day_id bigint not null, saved_at timestamptz not null default now());
alter table public.store_sale_vd_backup enable row level security;
insert into public.store_sale_vd_backup (sales_line_id, van_day_id)
  select id, van_day_id from public.sales_lines
   where van_day_id is not null and salesman_id is not null and not public.is_own_user(itrade_user, salesman_id)
  on conflict (sales_line_id) do nothing;
update public.sales_lines s set van_day_id = null
  from public.store_sale_vd_backup b where b.sales_line_id = s.id and s.van_day_id = b.van_day_id;
