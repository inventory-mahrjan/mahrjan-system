-- SALES TYPE BCR - CREATE (11-Dec-2026)
-- I Trade branch / store sale type BCR (e.g. MGAZ-BCR-000030, RAHEES, broken egg) is accepted by the sales import.
-- It is a store sale: not linked to any van day (store user), no salesman unless one is selected.
alter table public.sales_lines drop constraint sales_lines_tran_type_check;
alter table public.sales_lines add constraint sales_lines_tran_type_check check (tran_type = any (array['CR','SR','BSR','BCR']));
