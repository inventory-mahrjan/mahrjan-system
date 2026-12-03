-- RESTORE SR-005777 - REVERT: delete entry back under SHINOJ (cancels SR-005777 again); CR-039198 entry name back to ANSHEED
insert into public.sales_deletes (branch_id, del_date, invoice, user_name) values (1, '2026-11-24', 'MGAZ-SR-05777', 'SHINOJ');
update public.sales_lines set cancelled = cancelled where branch_id = 1 and invoice_no = 'MGAZ-SR-005777';
update public.sales_deletes set user_name = 'ANSHEED' where branch_id = 1 and invoice = 'MGAZ-CR-039198' and user_name = 'RAMSHAD';
