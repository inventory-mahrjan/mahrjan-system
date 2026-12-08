-- EMAIL RESEND NOT SCHEDULED - CREATE
-- A report sent with "Send report" (note 'Send report') does not count as the scheduled send,
-- so the automatic email to everyone ticked still goes out.
create or replace function public.mail_sent(p_report text, p_period text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.email_log where report = upper(p_report) and period = p_period and status in ('SENT','SKIPPED')
                 and coalesce(note, '') <> 'Send report') $$;
