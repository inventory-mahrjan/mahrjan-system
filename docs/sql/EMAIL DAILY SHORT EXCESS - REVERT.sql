-- EMAIL DAILY SHORT EXCESS - REVERT: removes the daily short & excess email data function and the report from recipients
update public.email_recipients set reports = array_remove(reports, 'DAILY_SE') where 'DAILY_SE' = any(reports);
drop function if exists public.mail_variation(date);
