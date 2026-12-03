-- =====================================================================
-- EMAIL VISIT LIST RULES - CREATE  (customer visit email, VISIT part of mail_daily only)
-- 1. Every customer has a last visit date: when there is no sale / sales return and no 1-Nov visit status,
--    the day the customer was created is used (not before 1-Nov-2026).
-- 2. Customers not visited for more than 45 days are left out of the list.
-- 3. A customer billed (sale or sales return) by a salesman in the last 45 days is added to that salesman's list,
--    as well as staying on the list of the salesman it is assigned to. Walk-in "cash customer" is not added.
-- The function as it was is kept in mail_daily_backup for the revert.
-- Revert: EMAIL VISIT LIST RULES - REVERT.sql
-- =====================================================================
create table if not exists public.mail_daily_backup (tag text primary key, def text not null, saved_at timestamptz default now());
alter table public.mail_daily_backup enable row level security;

do $$ declare d text; n text;
begin
  d := pg_get_functiondef('public.mail_daily(text,date)'::regprocedure);
  if position('c2a as (select cust.*' in d) > 0 then raise notice 'already done'; return; end if;
  insert into public.mail_daily_backup (tag, def) values ('before VISIT LIST RULES', d) on conflict (tag) do nothing;

  n := replace(d, 'where a.to_date is null and c.branch_id = b.id and c.active)',
    'where a.to_date is null and c.branch_id = b.id and c.active
                   union
                   select distinct sl.salesman_id, c.id, c.itrade_code, c.name from public.sales_lines sl join public.customers c on c.id = sl.customer_id
                    where sl.branch_id = b.id and sl.tran_type in (''CR'',''SR'') and not sl.cancelled and sl.tran_date between d - 44 and d
                      and sl.salesman_id is not null and c.branch_id = b.id and c.name !~* ''^\s*cash\s*customer'')');
  if n = d then raise exception 'cust part not found - nothing changed'; end if; d := n;

  n := replace(d, 'c2 as (select cust.*, greatest(lb.last, (select vb.last_visit from public.customer_visit_base vb where vb.customer_id = cust.cid and vb.last_visit <= d)) last,',
    'c2a as (select cust.*, coalesce(greatest(lb.last, (select vb.last_visit from public.customer_visit_base vb where vb.customer_id = cust.cid and vb.last_visit <= d)),
                    (select least(greatest(cc.created_at::date, date ''2026-11-01''), d) from public.customers cc where cc.id = cust.cid)) last,');
  if n = d then raise exception 'last part not found - nothing changed'; end if; d := n;

  n := replace(d, 'from cust left join lastb lb on lb.customer_id = cust.cid)',
    'from cust left join lastb lb on lb.customer_id = cust.cid),
      c2 as (select * from c2a where d - last <= 45)');
  if n = d then raise exception 'c2 part not found - nothing changed'; end if; d := n;

  execute d;
end $$;
