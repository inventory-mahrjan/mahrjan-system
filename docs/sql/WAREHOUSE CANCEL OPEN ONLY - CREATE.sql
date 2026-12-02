-- =====================================================================
-- WAREHOUSE CANCEL OPEN ONLY - CREATE
-- Cancel batch (PDT and portal): only an open batch (no return yet) can be cancelled.
-- Supervisor / accountant within 24 hours of issue, admin any time; reason required (as before).
-- Revert: WAREHOUSE CANCEL OPEN ONLY - REVERT.sql
-- =====================================================================
create or replace function public.wh_cancel(p_batch bigint, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare b public.wh_batches;
begin
  if coalesce(trim(p_reason),'') = '' then raise exception 'Reason is required'; end if;
  select * into b from public.wh_batches where id = p_batch for update;
  if not found then raise exception 'Batch not found'; end if;
  perform public.require_role(array['ADMIN','ACCOUNTANT','RECEIVER'], b.branch_id);
  if b.status = 'CANCELLED' then raise exception 'Already cancelled'; end if;
  if b.status <> 'ISSUED' then raise exception '% is already returned — only an open batch can be cancelled.', b.batch_no; end if;
  if now() - b.issued_at > interval '24 hours' and public.my_role() <> 'ADMIN' then
    raise exception 'Only admin can cancel a batch older than 24 hours'; end if;
  perform set_config('app.reason', p_reason, true);
  update public.wh_batches set status = 'CANCELLED', cancel_reason = p_reason where id = b.id;
end $$;
revoke execute on function public.wh_cancel(bigint, text) from public, anon;
grant execute on function public.wh_cancel(bigint, text) to authenticated;
