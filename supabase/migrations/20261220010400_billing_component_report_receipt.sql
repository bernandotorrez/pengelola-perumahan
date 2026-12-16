-- Migration 20261220010400: component income report and component lines in receipt snapshots
-- (docs/superpowers/specs/2026-12-16-komponen-tarif-ipl-design.md §5-§7)

create or replace function public.get_component_report(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_from date;
  v_to date;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  if not (
    private.has_role_fresh('bendahara')
    or private.has_role_fresh('super_admin')
    or private.has_role_fresh('ketua_rw')
  ) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  if p_from is null or p_to is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  v_from := date_trunc('month', p_from)::date;
  v_to := date_trunc('month', p_to)::date;
  if v_to < v_from
     or (extract(year from v_to) - extract(year from v_from)) * 12
        + extract(month from v_to) - extract(month from v_from) + 1 > 24 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'period', g.period,
        'component_id', g.component_id,
        'component_name', g.name,
        'billed', g.billed,
        'paid', g.paid,
        'outstanding', g.outstanding,
        'waived', g.waived
      )
      order by g.period, g.sort_order nulls last, g.name
    )
    from (
      select s.period,
             s.component_id,
             coalesce(max(bc.name), max(s.name)) as name,
             min(bc.sort_order) as sort_order,
             sum(s.amount)::bigint as billed,
             coalesce(sum(s.amount) filter (where s.status = 'paid'), 0)::bigint as paid,
             coalesce(sum(s.amount) filter (where s.status in ('unpaid', 'pending_verification', 'waiver_pending')), 0)::bigint as outstanding,
             coalesce(sum(s.amount) filter (where s.status = 'waived'), 0)::bigint as waived
      from (
        select b.period, i.component_id, i.name, b.status, i.amount
        from public.bill_items i
        join public.bills b on b.id = i.bill_id
        where b.estate_id = v_estate_id
          and b.bill_type = 'ipl'
          and b.status <> 'cancelled'
          and b.period between v_from and v_to
        union all
        select b.period, null::uuid, null::text, b.status, b.amount
        from public.bills b
        where b.estate_id = v_estate_id
          and b.bill_type = 'ipl'
          and b.status <> 'cancelled'
          and b.period between v_from and v_to
          and not exists (select 1 from public.bill_items i where i.bill_id = b.id)
      ) s
      left join public.billing_components bc on bc.id = s.component_id
      group by s.period, s.component_id
    ) g
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.get_component_report(date, date) from public, anon;
grant execute on function public.get_component_report(date, date) to authenticated;

-- Same function as in 20261210002300_billing_engine.sql; only the items query now also
-- carries each bill's components (empty for bills issued before components existed).
create or replace function private.issue_receipt_for_payment(
  p_payment_id uuid,
  p_issued_by uuid default auth.uid()
)
returns public.receipts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay public.payments;
  v_estate public.estates;
  v_unit public.units;
  v_payer_name text;
  v_verifier_name text;
  v_items jsonb;
  v_now_jkt timestamp := now() at time zone 'Asia/Jakarta';
  v_seq bigint;
  v_number text;
  v_code text;
  v_receipt public.receipts;
begin
  select * into v_pay from public.payments where id = p_payment_id;
  if v_pay.id is null then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  select * into v_estate from public.estates where id = v_pay.estate_id;
  select * into v_unit from public.units where id = v_pay.unit_id;

  if v_pay.submitted_by is not null then
    select full_name into v_payer_name from public.profiles where id = v_pay.submitted_by;
  end if;
  if v_payer_name is null then
    select r.full_name into v_payer_name
    from public.residents r
    join public.households h on h.id = r.household_id
    where r.unit_id = v_pay.unit_id
      and h.status = 'verified'
      and r.relationship = 'head'
      and r.is_active = true
    limit 1;
  end if;
  if v_payer_name is null then
    v_payer_name := 'Penanggung Rumah ' || v_unit.label;
  end if;

  if p_issued_by is not null then
    select full_name into v_verifier_name from public.profiles where id = p_issued_by;
  else
    v_verifier_name := 'Sistem Otomatis';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'bill_id', b.id,
        'bill_type', b.bill_type,
        'period', b.period,
        'label', coalesce(b.description, case
          when b.bill_type = 'ipl' and b.period is not null then 'IPL ' || to_char(b.period, 'YYYY-MM')
          else upper(b.bill_type::text)
        end),
        'amount', pa.amount,
        'components', coalesce((
          select jsonb_agg(
            jsonb_build_object('name', bi.name, 'amount', bi.amount)
            order by bc.sort_order, bc.created_at
          )
          from public.bill_items bi
          join public.billing_components bc on bc.id = bi.component_id
          where bi.bill_id = b.id
        ), '[]'::jsonb)
      ) order by b.period asc nulls last, b.created_at asc
    ),
    '[]'::jsonb
  ) into v_items
  from public.payment_allocations pa
  join public.bills b on b.id = pa.bill_id
  where pa.payment_id = v_pay.id;

  v_seq := private.next_number(v_pay.estate_id, 'receipt:' || to_char(v_now_jkt, 'YYYY'));
  v_number := v_estate.short_code || '/IPL/' || to_char(v_now_jkt, 'YYYY/MM') || '/' || lpad(v_seq::text, 5, '0');

  loop
    v_code := private.random_base32(10);
    exit when not exists (select 1 from public.receipts where public_code = v_code);
  end loop;

  insert into public.receipts (
    estate_id, payment_id, unit_id, number, public_code, issued_at, issued_by, snapshot
  ) values (
    v_pay.estate_id,
    v_pay.id,
    v_pay.unit_id,
    v_number,
    v_code,
    now(),
    p_issued_by,
    jsonb_build_object(
      'estate', v_estate.name,
      'unit_label', v_unit.label,
      'payer_name', v_payer_name,
      'verifier_name', coalesce(v_verifier_name, 'Bendahara'),
      'method', v_pay.method,
      'total', v_pay.amount,
      'items', v_items
    )
  )
  returning * into v_receipt;

  return v_receipt;
end;
$$;
revoke execute on function private.issue_receipt_for_payment(uuid, uuid) from public, anon, authenticated;
