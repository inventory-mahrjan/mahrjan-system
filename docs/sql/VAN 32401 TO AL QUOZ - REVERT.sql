-- VAN 32401 TO AL QUOZ - REVERT
update public.vans set branch_id = 2 where id = 11 and van_no = '32401';
update public.van_day set van_id = null where id = 577 and van_id = 11;
