-- EMAIL VISIT EXCLUDE OLD HEAD NOS - REVERT
update public.customers set visit_exclude = false where (branch_id, itrade_code) in (
  (1,'20030001159'),(1,'1005002057'),(1,'D/1302'),(1,'5004005143'),(2,'20030001190'),(2,'10010079'),(2,'D/01286'),(2,'10010077'));
