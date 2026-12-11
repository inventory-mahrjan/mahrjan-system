-- SALES TYPE BCR - REVERT (only works when no BCR line is in sales_lines)
alter table public.sales_lines drop constraint sales_lines_tran_type_check;
alter table public.sales_lines add constraint sales_lines_tran_type_check check (tran_type = any (array['CR','SR','BSR']));
