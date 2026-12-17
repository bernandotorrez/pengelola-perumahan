-- Migration 20261230010400: asset loans follow the approval matrix (D52).
-- Without a matrix for loans nothing changes: the asset's own flag and its managers decide. When the Super Admin
-- sets a matrix for loans, every loan waits for it and the roles and levels it names decide.

alter table public.asset_loans add column approval_level smallint not null default 0;

create or replace function public.request_asset_loan(
  p_asset_id uuid,
  p_quantity integer,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_purpose text,
  p_event_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_user_id uuid := auth.uid();
  v_unit_id uuid;
  v_asset public.assets;
  v_loan public.asset_loans;
  v_first_role public.app_role;
  v_needs boolean;
begin
  select h.unit_id into v_unit_id
  from public.residents r
  join public.households h on h.id = r.household_id and h.estate_id = r.estate_id
  where r.user_id = v_user_id and r.estate_id = v_estate_id and r.is_active and h.status = 'verified';

  if v_unit_id is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 1 or p_start_at is null or p_end_at is null
    or not isfinite(p_start_at) or not isfinite(p_end_at)
    or p_start_at < now() or p_end_at <= p_start_at
    or coalesce(char_length(btrim(p_purpose)), 0) not between 1 and 500
  then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  if p_event_id is not null and not exists (
    select 1 from public.events e
    where e.estate_id = v_estate_id and e.id = p_event_id
      and e.kind = 'community_activity' and e.status = 'scheduled' and e.end_at >= now()
      and private.in_audience(e.audience_type, e.audience_rt_ids, '{}'::uuid[], e.audience_roles)
  ) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  select * into v_asset from public.assets a
    where a.estate_id = v_estate_id and a.id = p_asset_id for update;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  perform private.check_asset_loan_capacity(v_asset, p_quantity, p_start_at, p_end_at);

  -- A loan waits when the asset says so or when the approval matrix names an approver for loans.
  select c.approver_role into v_first_role from private.approval_chain(v_estate_id, 'asset_loan', 0) c where c.level = 1;
  v_needs := v_asset.requires_approval or v_first_role is not null;

  insert into public.asset_loans (
    estate_id, asset_id, unit_id, borrower_id, quantity, start_at, end_at, purpose, event_id, status, decided_at
  )
  values (v_estate_id, v_asset.id, v_unit_id, v_user_id, p_quantity, p_start_at, p_end_at,
    btrim(p_purpose), p_event_id,
    case when v_needs then 'requested'::public.loan_status else 'approved'::public.loan_status end,
    case when not v_needs then now() end)
  returning * into v_loan;
  if v_loan.status = 'approved' then
    perform private.create_asset_rental_bill(v_loan, v_asset);
    perform private.notify_asset_loan(v_loan, v_asset);
  end if;
  if v_loan.status = 'requested' and v_first_role is not null then
    perform private.approval_notify_role(
      v_estate_id, v_first_role,
      'Peminjaman ' || v_asset.name || ' menunggu persetujuan',
      left(btrim(p_purpose), 140),
      '/admin/aset',
      jsonb_build_object('asset_loan_id', v_loan.id)
    );
  end if;
  return v_loan.id;
end;
$$;

create or replace function public.decide_asset_loan(p_loan_id uuid, p_decision text, p_reason text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_asset public.assets;
  v_loan public.asset_loans;
  v_matrix boolean;
  v_next record;
begin
  if p_decision is null or p_decision not in ('approve', 'reject')
    or (p_decision = 'reject' and coalesce(char_length(btrim(p_reason)), 0) not between 1 and 500)
  then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select a.* into v_asset
  from public.asset_loans l
  join public.assets a on a.estate_id = l.estate_id and a.id = l.asset_id
  where l.estate_id = v_estate_id and l.id = p_loan_id for update of a;

  if not found then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  select * into v_loan from public.asset_loans l
    where l.estate_id = v_estate_id and l.id = p_loan_id for update;
  -- With an approval matrix for loans the matrix decides who may act; without one the asset's managers do.
  v_matrix := exists (select 1 from private.approval_chain(v_estate_id, 'asset_loan', 0));
  if not v_matrix and not private.can_manage_asset_loan(v_estate_id, v_asset.id) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if v_loan.status <> 'requested' or (p_decision = 'approve' and v_loan.end_at <= now()) then
    raise exception 'asset.invalid_loan_status' using errcode = 'P0001';
  end if;
  if p_decision = 'approve' then
    perform private.check_asset_loan_capacity(v_asset, v_loan.quantity, v_loan.start_at, v_loan.end_at);
  end if;

  if v_matrix then
    select * into v_next from private.approval_next_level(
      v_estate_id, 'asset_loan', 0, v_loan.approval_level, v_loan.borrower_id, 'asset_loans', p_loan_id);
    perform private.approval_log(v_estate_id, 'asset_loan', 'asset_loans', p_loan_id, v_next.o_level, v_next.o_role,
      case when p_decision = 'approve' then 'approved' else 'rejected' end, p_reason);
    if p_decision = 'approve' and not v_next.o_is_final then
      update public.asset_loans set approval_level = v_next.o_level where id = p_loan_id;
      perform private.approval_notify_role(
        v_estate_id,
        (select c.approver_role from private.approval_chain(v_estate_id, 'asset_loan', 0) c where c.level = v_next.o_level + 1),
        'Peminjaman ' || v_asset.name || ' menunggu persetujuan tingkat ' || (v_next.o_level + 1),
        left(v_loan.purpose, 140),
        '/admin/aset',
        jsonb_build_object('asset_loan_id', p_loan_id)
      );
      return;
    end if;
  end if;

  update public.asset_loans l
    set status = case when p_decision = 'approve' then 'approved'::public.loan_status else 'rejected'::public.loan_status end,
        decided_by = auth.uid(), decided_at = now(),
        rejection_reason = case when p_decision = 'reject' then btrim(p_reason) end
    where l.estate_id = v_estate_id and l.id = p_loan_id returning * into v_loan;
  if v_loan.status = 'approved' then
    perform private.create_asset_rental_bill(v_loan, v_asset);
  end if;
  perform private.notify_asset_loan(v_loan, v_asset);
end;
$$;
