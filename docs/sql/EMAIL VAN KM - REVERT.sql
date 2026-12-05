-- EMAIL VAN KM - REVERT: VAN_LOAD back for whoever has VAN_KM; data function removed
update public.email_recipients set reports = array_append(array_remove(reports, 'VAN_KM'), 'VAN_LOAD')
 where 'VAN_KM' = any(reports) and not ('VAN_LOAD' = any(reports));
drop function if exists public.mail_vankm(date);
