-- AUDIT SKIP NO-CHANGE - CREATE
-- The change history (audit_log) saved a full before/after copy even when a save changed nothing
-- (e.g. the I Trade import writing the same sales lines again). About 31,000 such rows in 30 days.
-- 1) audit_row: an UPDATE where the old row equals the new row is not logged. Real changes are logged as before.
-- 2) existing history rows of UPDATEs where before = after are removed (they record no change).
-- No business table is touched; nothing in the app, portal or mailer reads audit_log.
begin;

do $$ declare f text; begin
  f := pg_get_functiondef('public.audit_row'::regproc);
  if f ~* 'old is not distinct from new' then return; end if;   -- already applied
  f := regexp_replace(f, '\mbegin\M', E'begin\n  if tg_op = ''UPDATE'' and old is not distinct from new then return new; end if;   -- skip saves that change nothing', 'i');
  execute f;
end $$;

delete from public.audit_log where action = 'UPDATE' and old_data = new_data;

commit;
