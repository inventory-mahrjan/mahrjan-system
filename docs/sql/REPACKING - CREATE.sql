-- REPACKING - CREATE
-- Repacking: good eggs from cleaning packed again. One entry, no issue/return:
-- packing staff + finished goods made (packs, country of origin, expiry, remarks) → posted with a number
-- MGAZ-RP-0001 / MGT-RP-0001. Can be edited or deleted later (deleted entries stay, status DELETED).
-- New tables only; production, cleaning and stock count are not touched.
begin;

create table public.wh_repack (
  id             bigint generated always as identity primary key,
  branch_id      bigint not null references public.branches(id),
  repack_no      text not null unique,
  work_date      date not null,
  shift          text not null check (shift in ('DAY','NIGHT')),
  status         text not null default 'POSTED' check (status in ('POSTED','DELETED')),
  staff_ids      bigint[] not null,
  duty_by        bigint not null references public.staff(id),       -- supervisor on duty
  total_packs    numeric(12,2) not null default 0,
  total_eggs     numeric(12,2) not null default 0,
  posted_at      timestamptz not null default now(),
  deleted_reason text,
  created_by     uuid default auth.uid(),
  updated_at     timestamptz,
  updated_by     uuid
);
create index wh_repack_day_idx on public.wh_repack (branch_id, work_date);

create table public.wh_repack_lines (
  id         bigint generated always as identity primary key,
  repack_id  bigint not null references public.wh_repack(id) on delete cascade,
  line_no    int not null,
  item_id    bigint not null references public.items(id),
  packs      numeric(12,2) not null check (packs > 0),
  egg_pcs    numeric(12,2) not null default 0,
  origin     text,
  exp_date   date,
  remarks    text
);
create index wh_repack_lines_idx on public.wh_repack_lines (repack_id);

create trigger trg_wh_repack_upd before update on public.wh_repack for each row execute function public.set_updated();
create trigger trg_wh_repack_audit after insert or update or delete on public.wh_repack for each row execute function public.audit_row();
alter table public.wh_repack enable row level security;
alter table public.wh_repack_lines enable row level security;
grant select on public.wh_repack, public.wh_repack_lines to authenticated;
create policy read_branch on public.wh_repack for select to authenticated
  using (public.can_branch(branch_id) and public.my_role() in ('ADMIN','ACCOUNTANT','RECEIVER','VIEWER'));
create policy read_by_repack on public.wh_repack_lines for select to authenticated
  using (exists (select 1 from public.wh_repack r where r.id = repack_id));

-- SAVE (new when p_id is null, otherwise replaces staff and lines of that entry)
-- p_lines: [{"item_id":1,"packs":30,"origin":"UAE","exp_date":"2027-01-20","remarks":"Mahrjan egg used"}, ...]
create or replace function public.wh_repack_save(p_id bigint, p_branch bigint, p_duty bigint, p_staff bigint[], p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_local timestamp := now() at time zone 'Asia/Dubai'; v_work date; v_shift text; v_pre text; v_no text; v_id bigint; v_bad text; r public.wh_repack;
begin
  perform public.wh_check_duty(p_duty, p_branch);
  if coalesce(array_length(p_staff,1),0) = 0 then raise exception 'Pick the packing staff.'; end if;
  select string_agg(x::text, ', ') into v_bad from unnest(p_staff) x
   where not exists (select 1 from public.staff s where s.id = x and s.role = 'PACKER' and s.active and (s.branch_id is null or s.branch_id = p_branch));
  if v_bad is not null then raise exception 'Not an active packer of this branch: %', v_bad; end if;

  drop table if exists t_rp;
  create temp table t_rp on commit drop as
  select row_number() over () ln, (x->>'item_id')::bigint it, round(coalesce((x->>'packs')::numeric,0)) packs,
         nullif(trim(x->>'origin'),'') origin, nullif(x->>'exp_date','')::date exp, nullif(trim(x->>'remarks'),'') remarks
    from jsonb_array_elements(coalesce(p_lines,'[]')) x where coalesce((x->>'packs')::numeric,0) > 0;
  if not exists (select 1 from t_rp) then raise exception 'Add at least one item.'; end if;
  if exists (select 1 from t_rp t left join public.items i on i.id = t.it and i.item_type = 'FG' where i.id is null) then
    raise exception 'Not a finished good in the list'; end if;

  if p_id is null then
    v_work  := (v_local - interval '5 hours')::date;
    v_shift := case when extract(hour from v_local) between 5 and 16 then 'DAY' else 'NIGHT' end;
    v_pre   := (select code from public.branches where id = p_branch) || '-RP-';
    perform pg_advisory_xact_lock(hashtext(v_pre));
    select v_pre || lpad((coalesce(max(substr(repack_no, length(v_pre)+1)::int),0) + 1)::text, 4, '0') into v_no
      from public.wh_repack where repack_no like v_pre || '%';
    insert into public.wh_repack (branch_id, repack_no, work_date, shift, staff_ids, duty_by)
    values (p_branch, v_no, v_work, v_shift, p_staff, p_duty) returning id into v_id;
  else
    select * into r from public.wh_repack where id = p_id;
    if r.id is null then raise exception 'Repack entry not found.'; end if;
    if r.branch_id <> p_branch then raise exception 'This repack belongs to another branch.'; end if;
    if r.status <> 'POSTED' then raise exception '% is deleted.', r.repack_no; end if;
    v_id := r.id;
    update public.wh_repack set staff_ids = p_staff, duty_by = p_duty, updated_by = auth.uid() where id = v_id;
    delete from public.wh_repack_lines where repack_id = v_id;
  end if;

  insert into public.wh_repack_lines (repack_id, line_no, item_id, packs, egg_pcs, origin, exp_date, remarks)
  select v_id, t.ln, t.it, t.packs, t.packs * coalesce(i.pcs_per_pack, 0), t.origin, t.exp, t.remarks
    from t_rp t join public.items i on i.id = t.it;
  update public.wh_repack set total_packs = (select coalesce(sum(packs),0) from public.wh_repack_lines where repack_id = v_id),
                              total_eggs  = (select coalesce(sum(egg_pcs),0) from public.wh_repack_lines where repack_id = v_id)
   where id = v_id returning * into r;
  return jsonb_build_object('id', r.id, 'repack_no', r.repack_no, 'work_date', r.work_date, 'shift', r.shift, 'total_packs', r.total_packs, 'total_eggs', r.total_eggs);
end $$;

-- DELETE (kept with status DELETED and the reason; left out of every report)
create or replace function public.wh_repack_delete(p_id bigint, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.wh_repack;
begin
  select * into r from public.wh_repack where id = p_id;
  if r.id is null then raise exception 'Repack entry not found.'; end if;
  perform public.require_role(array['ADMIN','RECEIVER','ACCOUNTANT'], r.branch_id);
  if r.status = 'DELETED' then return; end if;
  update public.wh_repack set status = 'DELETED', deleted_reason = nullif(trim(p_reason),''), updated_by = auth.uid() where id = p_id;
end $$;

revoke execute on function public.wh_repack_save, public.wh_repack_delete from public, anon;
grant execute on function public.wh_repack_save, public.wh_repack_delete to authenticated;
notify pgrst, 'reload schema';
commit;
