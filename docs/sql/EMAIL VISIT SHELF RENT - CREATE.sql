-- EMAIL VISIT SHELF RENT - CREATE
-- Visit status (email + portal): each customer row also carries its monthly shelf rent ('rent', null = no rent).
begin;
do $$ declare f text; begin
  f := pg_get_functiondef('public.mail_daily(text,date)'::regprocedure);
  if strpos(f, $a$'rent', (select cu.shelf_rent$a$) > 0 then return; end if;
  f := replace(f, $a$'tender', tender)$a$, $a$'tender', tender, 'rent', (select cu.shelf_rent from public.customers cu where cu.itrade_code = head limit 1))$a$);
  execute f;
end $$;
commit;
