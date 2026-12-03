-- =====================================================================
-- EMAIL VISIT EXCLUDE CUSTOMERS - CREATE
-- New customer flag visit_exclude: a customer marked here is not shown in the customer visit email.
-- Marked now: C/0212 AL MADEENA TOUCH CATERING SERVIECE LLC and D01080 AL MADEENA TOUCH CATERIMG (Al Quoz).
-- Sales, reports and the customer master are not affected.
-- Revert: EMAIL VISIT EXCLUDE CUSTOMERS - REVERT.sql
-- =====================================================================
alter table public.customers add column if not exists visit_exclude boolean not null default false;
update public.customers set visit_exclude = true where branch_id = 1 and itrade_code in ('C/0212', 'D01080');

do $$ declare d text; n text;
begin
  d := pg_get_functiondef('public.mail_daily(text,date)'::regprocedure);
  if position('not c.visit_exclude' in d) > 0 then raise notice 'already done'; return; end if;
  insert into public.mail_daily_backup (tag, def) values ('before VISIT EXCLUDE', d) on conflict (tag) do nothing;
  n := replace(d, 'where c.branch_id = b.id and c.active
                        and (case when', 'where c.branch_id = b.id and c.active and not c.visit_exclude
                        and (case when');
  if n = d then raise exception 'VISIT text not as expected - nothing changed'; end if;
  execute n;
end $$;
