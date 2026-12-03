-- RESTORE SR-005777 - CREATE
-- Checked against the iTrade Sales Detailed Report (01-Jun to 01-Dec-2026):
-- 1. MGAZ-SR-005777 (RAMSHAD, 24-Nov-2026, PASONS 27, -100.80 credit) is still in iTrade. It was cancelled by a DELETE entry
--    made under SHINOJ on 24-Nov. Removing that entry un-cancels the lines (trg_sales_deletes_apply).
-- 2. MGAZ-CR-039198 (RAMSHAD, 17-Nov) is NOT in iTrade, so it stays deleted; the entry's name is corrected ANSHEED -> RAMSHAD.
-- Revert: RESTORE SR-005777 - REVERT.sql
delete from public.sales_deletes where branch_id = 1 and invoice = 'MGAZ-SR-05777' and user_name = 'SHINOJ' and del_date = '2026-11-24';
update public.sales_deletes set user_name = 'RAMSHAD' where branch_id = 1 and invoice = 'MGAZ-CR-039198' and user_name = 'ANSHEED';
