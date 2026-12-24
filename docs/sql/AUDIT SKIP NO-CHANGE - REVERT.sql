-- AUDIT SKIP NO-CHANGE - REVERT
-- Puts audit_row back to logging every UPDATE. (The removed no-change history rows cannot be restored; they held no change.)
begin;
do $$ declare f text; begin
  f := pg_get_functiondef('public.audit_row'::regproc);
  f := replace(f, E'\n  if tg_op = ''UPDATE'' and old is not distinct from new then return new; end if;   -- skip saves that change nothing', '');
  execute f;
end $$;
commit;
