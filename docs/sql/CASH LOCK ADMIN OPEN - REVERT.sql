-- back to: every role locked after 5 days
create or replace function public.cash_day_locked(p_date date) returns boolean language sql stable as $$
  select p_date < (now() at time zone 'Asia/Dubai')::date - 5 $$;
