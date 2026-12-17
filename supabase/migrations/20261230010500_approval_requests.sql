-- Migration 20261230010500: voiding a receipt and publishing a levy can wait for approval (D52).
-- Neither has a pending state of its own, so a request row (approval_requests) holds them. With no matrix rule for
-- the amount, both still happen at once as before. -1 returned by publish_levy means "sent for approval".

create or replace function private.do_void_receipt(p_receipt_id uuid, p_reason text, p_actor uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_receipt public.receipts;
  v_pay public.payments;
  v_uc record;
begin
  select * into v_receipt from public.receipts where id = p_receipt_id for update;
  if v_receipt.id is null or v_receipt.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_receipt.voided_at is not null then
    raise exception 'billing.payment_not_pending' using errcode = 'P0001';
  end if;

  select * into v_pay from public.payments where id = v_receipt.payment_id for update;

  update public.receipts
  set voided_at = now(),
      void_reason = trim(p_reason)
  where id = p_receipt_id;

  -- Closed period guard on cash_transactions will reject with 'billing.period_closed' if closed
  update public.cash_transactions
  set status = 'void',
      void_reason = trim(p_reason),
      voided_by = p_actor,
      voided_at = now(),
      updated_at = now()
  where payment_id = v_pay.id
    and status <> 'void';

  for v_uc in
    select unit_id, amount
    from public.unit_credits
    where source_payment_id = v_pay.id
       or applied_payment_id = v_pay.id
  loop
    insert into public.unit_credits (
      estate_id, unit_id, amount, note, created_by
    ) values (
      v_estate_id, v_uc.unit_id, -v_uc.amount,
      'Pembalikan void kuitansi ' || v_receipt.number || ': ' || trim(p_reason),
      p_actor
    );
  end loop;

  update public.payments
  set status = 'cancelled',
      note = coalesce(note || ' ', '') || '[VOID: ' || trim(p_reason) || ']',
      updated_at = now()
  where id = v_pay.id;

  update public.bills
  set status = 'unpaid',
      paid_at = null,
      updated_at = now()
  where id in (
    select bill_id from public.payment_allocations
    where payment_id = v_pay.id
  )
    and status = 'paid';
end;
$$;
revoke all on function private.do_void_receipt(uuid, text, uuid) from public, anon, authenticated;

create or replace function private.billable_house_count(p_estate_id uuid, p_audience uuid[])
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int
  from public.units u
  where u.estate_id = p_estate_id
    and u.is_billable = true
    and (p_audience is null or u.rt_id = any (p_audience))
$$;

-- publish_levy's work, called at once or after the approvals.
create or replace function private.do_publish_levy(p_levy_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_levy public.levies;
  v_bill_ids uuid[];
  v_bill record;
  v_uids uuid[];
begin
  select * into v_levy from public.levies where id = p_levy_id for update;
  if v_levy.id is null or v_levy.estate_id <> v_estate_id or v_levy.status <> 'draft' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  update public.levies
  set status = 'published',
      updated_at = now()
  where id = p_levy_id;

  with inserted as (
    insert into public.bills (
      estate_id, unit_id, rt_id, block_id, bill_type, levy_id, description, amount, due_date, status
    )
    select v_estate_id, u.id, u.rt_id, u.block_id, 'levy', v_levy.id,
           v_levy.name, v_levy.amount, v_levy.due_date, 'unpaid'
    from public.units u
    where u.estate_id = v_estate_id
      and u.is_billable = true
      and (v_levy.audience_rt_ids is null or u.rt_id = any(v_levy.audience_rt_ids))
      and not exists (
        select 1 from public.bills b
        where b.unit_id = u.id
          and b.levy_id = v_levy.id
          and b.status <> 'cancelled'
      )
    returning id, unit_id
  )
  select coalesce(array_agg(id), '{}'::uuid[]) into v_bill_ids from inserted;

  for v_bill in
    select id, unit_id from public.bills where id = any(v_bill_ids)
  loop
    v_uids := private.get_unit_bill_recipients(v_bill.unit_id);
    perform private.notify_users(
      v_estate_id,
      v_uids,
      'billing',
      'Iuran ' || v_levy.name || ' sudah dibuka',
      'Tagihan sebesar Rp ' || replace(trim(to_char(v_levy.amount, '999,999,999,999')), ',', '.')
        || ' sudah dibuka untuk dibayar. Jatuh tempo ' || extract(day from v_levy.due_date)::int || ' '
        || (array['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'])[extract(month from v_levy.due_date)::int]
        || ' ' || extract(year from v_levy.due_date)::int || '.',
      '/tagihan',
      jsonb_build_object('bill_id', v_bill.id, 'levy_id', v_levy.id),
      'normal',
      true
    );
  end loop;

  return coalesce(array_length(v_bill_ids, 1), 0);

end;
$$;
revoke all on function private.do_publish_levy(uuid) from public, anon, authenticated;

-- A levy with a pending request cannot be changed or discarded meanwhile.
create or replace function private.levies_guard_pending()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.approval_requests r where r.ref_table = 'levies' and r.ref_id = old.id and r.status = 'pending') then
    raise exception 'approval.request_pending' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger levies_guard_pending before update on public.levies
  for each row execute function private.levies_guard_pending();

-- void_receipt now says what happened: 'voided' at once, or 'pending_approval' when the matrix asks for approval.
drop function public.void_receipt(uuid, text);
create function public.void_receipt(
  p_receipt_id uuid,
  p_reason text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_receipt public.receipts;
  v_amount bigint;
  v_first_role public.app_role;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not (
    private.has_role_fresh('bendahara')
    or private.has_role_fresh('ketua_rw')
    or private.has_role_fresh('super_admin')
  ) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  if nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_receipt from public.receipts where id = p_receipt_id for update;
  if v_receipt.id is null or v_receipt.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  if v_receipt.voided_at is not null then
    raise exception 'billing.payment_not_pending' using errcode = 'P0001';
  end if;

  select p.amount into v_amount from public.payments p where p.id = v_receipt.payment_id;
  select c.approver_role into v_first_role
  from private.approval_chain(v_estate_id, 'receipt_void', coalesce(v_amount, 0)) c where c.level = 1;

  if v_first_role is null then
    perform private.do_void_receipt(p_receipt_id, p_reason, v_uid);
    return 'voided';
  end if;

  if exists (select 1 from public.approval_requests r where r.ref_table = 'receipts' and r.ref_id = p_receipt_id and r.status = 'pending') then
    raise exception 'approval.request_pending' using errcode = 'P0001';
  end if;
  insert into public.approval_requests (estate_id, subject, ref_table, ref_id, amount, reason, requested_by)
  values (v_estate_id, 'receipt_void', 'receipts', p_receipt_id, coalesce(v_amount, 0), trim(p_reason), v_uid);
  perform private.approval_notify_role(
    v_estate_id, v_first_role,
    'Pembatalan kuitansi ' || v_receipt.number || ' menunggu persetujuan',
    'Alasan: ' || left(trim(p_reason), 140),
    '/admin/persetujuan',
    jsonb_build_object('receipt_id', p_receipt_id)
  );
  return 'pending_approval';
end;
$$;
revoke execute on function public.void_receipt(uuid, text) from public, anon;
grant execute on function public.void_receipt(uuid, text) to authenticated;

create or replace function public.publish_levy(p_levy_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_levy public.levies;
  v_total bigint;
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

  select * into v_levy from public.levies where id = p_levy_id for update;
  if v_levy.id is null or v_levy.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  if v_levy.status <> 'draft' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  -- The amount the matrix looks at is everything the levy will bill.
  v_total := v_levy.amount * private.billable_house_count(v_estate_id, v_levy.audience_rt_ids);
  select c.approver_role into v_first_role
  from private.approval_chain(v_estate_id, 'levy_publish', v_total) c where c.level = 1;

  if v_first_role is null then
    return private.do_publish_levy(p_levy_id);
  end if;

  if exists (select 1 from public.approval_requests r where r.ref_table = 'levies' and r.ref_id = p_levy_id and r.status = 'pending') then
    raise exception 'approval.request_pending' using errcode = 'P0001';
  end if;
  insert into public.approval_requests (estate_id, subject, ref_table, ref_id, amount, reason, requested_by)
  values (v_estate_id, 'levy_publish', 'levies', p_levy_id, v_total, v_levy.name, v_uid);
  perform private.approval_notify_role(
    v_estate_id, v_first_role,
    'Penerbitan iuran ' || v_levy.name || ' menunggu persetujuan',
    'Total tagihan Rp ' || replace(trim(to_char(v_total, '999,999,999,999')), ',', '.'),
    '/admin/persetujuan',
    jsonb_build_object('levy_id', p_levy_id)
  );
  return -1;
end;
$$;
revoke execute on function public.publish_levy(uuid) from public, anon;
grant execute on function public.publish_levy(uuid) to authenticated;

create or replace function public.decide_approval_request(
  p_request_id uuid,
  p_decision text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_req public.approval_requests;
  v_next record;
  v_label text;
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
  if p_decision is null or p_decision not in ('approve', 'reject')
     or (p_decision = 'reject' and nullif(trim(coalesce(p_reason, '')), '') is null) then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_req from public.approval_requests where id = p_request_id for update;
  if v_req.id is null or v_req.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_next from private.approval_next_level(
    v_estate_id, v_req.subject, v_req.amount, v_req.level_done, v_req.requested_by, v_req.ref_table, v_req.ref_id);
  perform private.approval_log(v_estate_id, v_req.subject, v_req.ref_table, v_req.ref_id, v_next.o_level, v_next.o_role,
    case when p_decision = 'approve' then 'approved' else 'rejected' end, p_reason);

  v_label := case v_req.subject when 'receipt_void' then 'Pembatalan kuitansi' else 'Penerbitan iuran' end;

  if p_decision = 'reject' then
    update public.approval_requests set status = 'rejected', decided_at = now() where id = p_request_id;
    perform private.notify_users(v_estate_id, array[v_req.requested_by], 'approval',
      v_label || ' ditolak', left(trim(p_reason), 140), '/admin/persetujuan',
      jsonb_build_object('approval_request_id', p_request_id), 'normal', true);
    return;
  end if;

  if not v_next.o_is_final then
    update public.approval_requests set level_done = v_next.o_level where id = p_request_id;
    perform private.approval_notify_role(
      v_estate_id,
      (select c.approver_role from private.approval_chain(v_estate_id, v_req.subject, v_req.amount) c where c.level = v_next.o_level + 1),
      v_label || ' menunggu persetujuan tingkat ' || (v_next.o_level + 1),
      left(coalesce(v_req.reason, ''), 140),
      '/admin/persetujuan',
      jsonb_build_object('approval_request_id', p_request_id)
    );
    return;
  end if;

  -- Mark it approved first: the levy guard lets the publication through only once nothing is pending.
  update public.approval_requests set status = 'approved', level_done = v_next.o_level, decided_at = now() where id = p_request_id;
  if v_req.subject = 'receipt_void' then
    perform private.do_void_receipt(v_req.ref_id, v_req.reason, v_req.requested_by);
  else
    perform private.do_publish_levy(v_req.ref_id);
  end if;
  perform private.notify_users(v_estate_id, array[v_req.requested_by], 'approval',
    v_label || ' disetujui', left(coalesce(v_req.reason, ''), 140), '/admin/persetujuan',
    jsonb_build_object('approval_request_id', p_request_id), 'normal', true);
end;
$$;
revoke execute on function public.decide_approval_request(uuid, text, text) from public, anon;
grant execute on function public.decide_approval_request(uuid, text, text) to authenticated;

create or replace function public.cancel_approval_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_req public.approval_requests;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  select * into v_req from public.approval_requests where id = p_request_id for update;
  if v_req.id is null or v_req.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  if v_req.requested_by <> v_uid and not private.has_role_fresh('super_admin') then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  update public.approval_requests set status = 'cancelled', decided_at = now() where id = p_request_id;
end;
$$;
revoke execute on function public.cancel_approval_request(uuid) from public, anon;
grant execute on function public.cancel_approval_request(uuid) to authenticated;

-- The pending requests the board can see, with what they are about and whether the caller may decide next.
create or replace function public.list_pending_approvals()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_out jsonb := '[]'::jsonb;
  v_req record;
  v_title text;
  v_detail text;
  v_next_role public.app_role;
  v_can boolean;
begin
  if v_estate_id is null or not private.is_board() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  for v_req in
    select r.*, coalesce(pr.full_name, 'Pengurus') as requester_name
    from public.approval_requests r
    left join public.profiles pr on pr.id = r.requested_by
    where r.estate_id = v_estate_id and r.status = 'pending'
    order by r.created_at
  loop
    if v_req.subject = 'receipt_void' then
      select 'Batalkan kuitansi ' || rc.number, coalesce(un.label || ' · ', '') || 'Alasan: ' || coalesce(v_req.reason, '')
      into v_title, v_detail
      from public.receipts rc
      left join public.units un on un.id = rc.unit_id
      where rc.id = v_req.ref_id;
    else
      select 'Terbitkan iuran ' || lv.name,
             private.billable_house_count(v_estate_id, lv.audience_rt_ids) || ' rumah, Rp ' || replace(trim(to_char(lv.amount, '999,999,999,999')), ',', '.') || ' per rumah'
      into v_title, v_detail
      from public.levies lv where lv.id = v_req.ref_id;
    end if;
    select c.approver_role into v_next_role
    from private.approval_chain(v_estate_id, v_req.subject, v_req.amount) c where c.level = v_req.level_done + 1;
    v_can := v_next_role is not null
      and (private.has_role_fresh(v_next_role) or private.has_role_fresh('super_admin'))
      and v_req.requested_by <> v_uid
      and not exists (select 1 from public.approval_steps s where s.ref_table = v_req.ref_table and s.ref_id = v_req.ref_id and s.decided_by = v_uid and s.decision = 'approved');
    v_out := v_out || jsonb_build_object(
      'id', v_req.id, 'subject', v_req.subject, 'title', v_title, 'detail', v_detail,
      'amount', v_req.amount, 'level_done', v_req.level_done, 'next_role', v_next_role,
      'requested_by_name', v_req.requester_name, 'created_at', v_req.created_at, 'can_decide', coalesce(v_can, false),
      'mine', v_req.requested_by = v_uid
    );
  end loop;
  return v_out;
end;
$$;
revoke execute on function public.list_pending_approvals() from public, anon;
grant execute on function public.list_pending_approvals() to authenticated;
