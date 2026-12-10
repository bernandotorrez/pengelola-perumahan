-- Migration 002400: Resident unit balance RPC & pending payment cancellation (docs/07 §2.2, T1.16)

create or replace function public.get_unit_balance(p_unit_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_unit public.units;
  v_is_full_view boolean;
  v_move_in date := coalesce(private.my_move_in(), '1900-01-01'::date);
  v_unpaid_count integer;
  v_unpaid_total bigint;
  v_pending_total bigint;
  v_waiver_pending_total bigint;
  v_credit_balance bigint;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select * into v_unit from public.units where id = p_unit_id;
  if v_unit.id is null or v_unit.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not (
    p_unit_id = any(private.my_unit_ids())
    or private.has_any_role(array['bendahara','ketua_rw','super_admin'])
    or v_unit.rt_id = any(private.rt_scopes())
  ) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  v_is_full_view := (
    p_unit_id = any(private.my_owned_unit_ids())
    or private.has_any_role(array['bendahara','ketua_rw','super_admin'])
    or v_unit.rt_id = any(private.rt_scopes())
  );

  select
    count(*) filter (where status = 'unpaid')::int,
    coalesce(sum(amount) filter (where status = 'unpaid'), 0)::bigint,
    coalesce(sum(amount) filter (where status = 'pending_verification'), 0)::bigint,
    coalesce(sum(amount) filter (where status = 'waiver_pending'), 0)::bigint
  into v_unpaid_count, v_unpaid_total, v_pending_total, v_waiver_pending_total
  from public.bills b
  where b.unit_id = p_unit_id
    and (
      v_is_full_view
      or coalesce(b.period, (b.created_at at time zone 'Asia/Jakarta')::date) >= v_move_in
    );

  select coalesce(sum(amount), 0)::bigint into v_credit_balance
  from public.unit_credits
  where unit_id = p_unit_id;

  return jsonb_build_object(
    'unit_id', p_unit_id,
    'unpaid_count', coalesce(v_unpaid_count, 0),
    'unpaid_total', coalesce(v_unpaid_total, 0),
    'pending_total', coalesce(v_pending_total, 0),
    'waiver_pending_total', coalesce(v_waiver_pending_total, 0),
    'credit_balance', coalesce(v_credit_balance, 0)
  );
end;
$$;
revoke execute on function public.get_unit_balance(uuid) from public, anon;
grant execute on function public.get_unit_balance(uuid) to authenticated;

create or replace function public.cancel_payment(p_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_pay public.payments;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select * into v_pay from public.payments where id = p_payment_id for update;
  if v_pay.id is null or v_pay.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_pay.submitted_by is distinct from auth.uid() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if v_pay.status <> 'pending' then
    raise exception 'billing.payment_not_pending' using errcode = 'P0001';
  end if;

  update public.payments
  set status = 'cancelled',
      updated_at = now()
  where id = p_payment_id;

  update public.bills
  set status = 'unpaid',
      updated_at = now()
  where id in (
    select bill_id from public.payment_allocations
    where payment_id = p_payment_id
  )
    and status = 'pending_verification';
end;
$$;
revoke execute on function public.cancel_payment(uuid) from public, anon;
grant execute on function public.cancel_payment(uuid) to authenticated;
