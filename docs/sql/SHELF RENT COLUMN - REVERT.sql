-- SHELF RENT COLUMN - REVERT  (removes the column and the rent amounts in it)
begin;
alter table public.customers drop column if exists shelf_rent;
notify pgrst, 'reload schema';
commit;
