-- STORE SALE DETACH PAST - REVERT: put every detached store bill back on its van day
update public.sales_lines s set van_day_id = b.van_day_id
  from public.store_sale_vd_backup b where b.sales_line_id = s.id and s.van_day_id is null;
