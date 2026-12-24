-- SHELF RENT COLUMN - CREATE
-- Monthly shelf rent (AED) per customer, shown and edited (admin) in Customer > Customer list.
-- Empty = no rent. The rent amounts themselves are entered in the portal / database only (not kept in this public repo).
begin;
alter table public.customers add column if not exists shelf_rent numeric(12,2) check (shelf_rent is null or shelf_rent >= 0);
comment on column public.customers.shelf_rent is 'Monthly shelf rent in AED; null = no rent';
notify pgrst, 'reload schema';
commit;
