-- EMAIL VISIT SHELF RENT - REVERT
begin;
do $$ declare f text; begin
  f := pg_get_functiondef('public.mail_daily(text,date)'::regprocedure);
  f := replace(f, $a$'tender', tender, 'rent', (select cu.shelf_rent from public.customers cu where cu.itrade_code = head limit 1))$a$, $a$'tender', tender)$a$);
  execute f;
end $$;
commit;
