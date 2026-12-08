-- EMAIL RESEND - REVERT
drop function if exists public.mail_resend_request(text, text[], date);
drop function if exists public.mail_resend_take();
drop function if exists public.mail_resend_done(bigint, text, text);
drop table if exists public.mail_resend;
