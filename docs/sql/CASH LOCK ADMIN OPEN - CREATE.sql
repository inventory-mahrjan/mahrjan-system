-- Cash sheet: days older than 5 days stay locked for the accountant; ADMIN can edit any day.
-- Used by save_cash_opening, save_cash_count, save_petty_cash (no change to those functions).
create or replace function public.cash_day_locked(p_date date) returns boolean language sql stable as $$
  select p_date < (now() at time zone 'Asia/Dubai')::date - 5 and coalesce(public.my_role(), '') <> 'ADMIN' $$;
