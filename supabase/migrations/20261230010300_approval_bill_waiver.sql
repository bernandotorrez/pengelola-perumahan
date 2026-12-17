-- Migration 20261230010300: bill waivers follow the approval matrix (D52).
-- The waiver of a bill is proposed by the treasurer and approved at the levels the matrix names for its amount
-- (by default the Ketua RW, one level). When the matrix asks for nobody at that amount the waiver is final at once.

alter table public.bills add column waiver_level smallint not null default 0;

create or replace function public.waive_bill(
  p_bill_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_bill public.bills;
  v_first_role public.app_role;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not (private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  if nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_bill from public.bills where id = p_bill_id for update;
  if v_bill.id is null or v_bill.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_bill.status <> 'unpaid' then
    raise exception 'billing.bill_not_payable' using errcode = 'P0001';
  end if;

  -- Who approves a waiver of this amount comes from the approval matrix. When the matrix asks for nobody at
  -- this amount, the waiver takes effect at once.
  select c.approver_role into v_first_role
  from private.approval_chain(v_estate_id, 'bill_waiver', v_bill.amount) c
  where c.level = 1;

  if v_first_role is null then
    update public.bills
    set status = 'waived',
        waived_reason = trim(p_reason),
        waived_by = v_uid,
        waive_approved_by = v_uid,
        waiver_level = 0,
        updated_at = now()
    where id = p_bill_id;
    return;
  end if;

  update public.bills
  set status = 'waiver_pending',
      waived_reason = trim(p_reason),
      waived_by = v_uid,
      waiver_level = 0,
      updated_at = now()
  where id = p_bill_id;

  perform private.approval_notify_role(
    v_estate_id,
    v_first_role,
    'Pengajuan pembebasan tagihan menunggu persetujuan',
    'Alasan: ' || trim(p_reason),
    '/admin/tagihan',
    jsonb_build_object('bill_id', p_bill_id)
  );
end;
$$;
revoke execute on function public.waive_bill(uuid, text) from public, anon;
grant execute on function public.waive_bill(uuid, text) to authenticated;

create or replace function public.approve_waiver(
  p_bill_id uuid,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_bill public.bills;
  v_next record;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not private.has_any_role(array['ketua_rw', 'sekretaris', 'bendahara', 'super_admin']) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  select * into v_bill from public.bills where id = p_bill_id for update;
  if v_bill.id is null or v_bill.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_bill.status <> 'waiver_pending' then
    raise exception 'billing.bill_not_payable' using errcode = 'P0001';
  end if;

  select * into v_next from private.approval_next_level(
    v_estate_id, 'bill_waiver', v_bill.amount, v_bill.waiver_level, v_bill.waived_by, 'bills', p_bill_id);
  perform private.approval_log(v_estate_id, 'bill_waiver', 'bills', p_bill_id, v_next.o_level, v_next.o_role, 'approved', p_note);

  if v_next.o_is_final then
    update public.bills
    set status = 'waived',
        waive_approved_by = v_uid,
        waiver_level = v_next.o_level,
        waived_reason = case
          when nullif(trim(coalesce(p_note, '')), '') is not null
            then v_bill.waived_reason || ' (' || case when v_next.o_role = 'ketua_rw' then 'Ketua RW' else replace(v_next.o_role::text, '_', ' ') end || ': ' || trim(p_note) || ')'
          else v_bill.waived_reason
        end,
        updated_at = now()
    where id = p_bill_id;
  else
    update public.bills set waiver_level = v_next.o_level, updated_at = now() where id = p_bill_id;
    perform private.approval_notify_role(
      v_estate_id,
      (select c.approver_role from private.approval_chain(v_estate_id, 'bill_waiver', v_bill.amount) c where c.level = v_next.o_level + 1),
      'Pembebasan tagihan menunggu persetujuan tingkat ' || (v_next.o_level + 1),
      'Alasan: ' || v_bill.waived_reason,
      '/admin/tagihan',
      jsonb_build_object('bill_id', p_bill_id)
    );
  end if;
end;
$$;
revoke execute on function public.approve_waiver(uuid, text) from public, anon;
grant execute on function public.approve_waiver(uuid, text) to authenticated;

create or replace function public.reject_waiver(
  p_bill_id uuid,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_bill public.bills;
  v_next record;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not private.has_any_role(array['ketua_rw', 'sekretaris', 'bendahara', 'super_admin']) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  select * into v_bill from public.bills where id = p_bill_id for update;
  if v_bill.id is null or v_bill.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_bill.status <> 'waiver_pending' then
    raise exception 'billing.bill_not_payable' using errcode = 'P0001';
  end if;

  select * into v_next from private.approval_next_level(
    v_estate_id, 'bill_waiver', v_bill.amount, v_bill.waiver_level, v_bill.waived_by, 'bills', p_bill_id);
  perform private.approval_log(v_estate_id, 'bill_waiver', 'bills', p_bill_id, v_next.o_level, v_next.o_role, 'rejected', p_note);

  update public.bills
  set status = 'unpaid',
      waived_reason = case
        when nullif(trim(coalesce(p_note, '')), '') is not null then trim(p_note)
        else null
      end,
      waived_by = null,
      waiver_level = 0,
      updated_at = now()
  where id = p_bill_id;
end;
$$;
revoke execute on function public.reject_waiver(uuid, text) from public, anon;
grant execute on function public.reject_waiver(uuid, text) to authenticated;
