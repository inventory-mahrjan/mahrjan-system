-- VAN 32401 TO AL QUOZ - CREATE
-- Van 32401 (id 11) moved from Ajman to Al Quoz (used by MUNAVAR from Dec 2026; Ajman's old van days keep it).
-- MUNAVAR's 05-Dec loading gets its vehicle back (it was blanked by an Office entry save at 19:34).
update public.vans set branch_id = 1 where id = 11 and van_no = '32401';
update public.van_day set van_id = 11 where id = 577 and van_id is null;
