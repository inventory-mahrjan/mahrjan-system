-- EMAIL RESEND - CREATE
-- Admin → Email reports → "Send report": the admin picks an email, ticks reports and a date.
-- The request waits here; the mailer (jobResend, every 5 minutes) sends it with the latest data and marks it done.
create table public.mail_resend (
  id            bigint generated always as identity primary key,
  email         text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  reports       text[] not null,
  on_date       date not null,
  status        text not null default 'QUEUED' check (status in ('QUEUED','SENDING','SENT','FAILED')),
  note          text,
  requested_by  uuid default auth.uid(),
  requested_at  timestamptz not null default now(),
  done_at       timestamptz
);
alter table public.mail_resend enable row level security;
create policy admin_read on public.mail_resend for select to authenticated using (public.my_role() = 'ADMIN');
grant select on public.mail_resend to authenticated;

-- portal (admin only): queue a request
create or replace function public.mail_resend_request(p_email text, p_reports text[], p_date date)
returns bigint language plpgsql security definer set search_path = public as $$
declare ok text[] := array['SALES_QTY','DAMAGE','GRV','VISIT','DAILY_SE','VAN_KM','VARIANCE','FOC','EXPIRY','QTY_MTD','STOCK_COUNT']; r text[]; id bigint;
begin
  if public.my_role() is distinct from 'ADMIN' then raise exception 'Only admin can send reports'; end if;
  p_email := lower(trim(p_email));
  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Email is not valid'; end if;
  select array_agg(distinct upper(x)) into r from unnest(p_reports) x;
  if r is null or not (r <@ ok) then raise exception 'Tick at least one report'; end if;
  if p_date is null or p_date > (now() at time zone 'Asia/Dubai')::date then raise exception 'Pick a date up to today'; end if;
  insert into public.mail_resend (email, reports, on_date) values (p_email, r, p_date) returning mail_resend.id into id;
  return id;
end $$;

-- mailer: take the waiting requests (marked SENDING so two runs never send twice)
create or replace function public.mail_resend_take()
returns table (id bigint, email text, name text, reports text[], on_date date) language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() not in ('ADMIN','VIEWER') then raise exception 'Not allowed'; end if;
  return query
  with t as (update public.mail_resend m set status = 'SENDING' where m.status = 'QUEUED' returning m.id, m.email, m.reports, m.on_date)
  select t.id, t.email, (select r.name from public.email_recipients r where lower(r.email) = t.email limit 1), t.reports, t.on_date from t order by t.id;
end $$;

-- mailer: finish a request
create or replace function public.mail_resend_done(p_id bigint, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() not in ('ADMIN','VIEWER') then raise exception 'Not allowed'; end if;
  update public.mail_resend set status = case when p_status = 'SENT' then 'SENT' else 'FAILED' end, note = left(p_note, 500), done_at = now() where id = p_id;
end $$;

revoke execute on function public.mail_resend_request, public.mail_resend_take, public.mail_resend_done from public, anon;
grant execute on function public.mail_resend_request, public.mail_resend_take, public.mail_resend_done to authenticated;
