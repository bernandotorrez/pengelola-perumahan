-- A resident's loan request now reaches the managers even when the approval matrix has no rule for loans.
-- Until now only matrix approvers were told; an asset that merely "needs approval" left its managers
-- (Ketua, Sekretaris, Admin Sistem and the asset's PIC) unaware until they opened the screen.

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
  v_gated boolean;
  v_needs boolean;
  v_managers uuid[];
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
  v_gated := private.approval_needs(v_estate_id, 'asset_loan', 0);
  v_needs := v_asset.requires_approval or v_gated;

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
  if v_loan.status = 'requested' and v_gated then
    perform private.approval_notify_level(
      v_estate_id, 'asset_loan', 0, 1::smallint,
      'Peminjaman ' || v_asset.name || ' menunggu persetujuan',
      left(btrim(p_purpose), 140),
      '/admin/aset',
      jsonb_build_object('asset_loan_id', v_loan.id)
    );
  elsif v_loan.status = 'requested' then
    -- No matrix rule: the asset's managers decide, so they are the ones told (same people as private.can_manage_asset_loan).
    select coalesce(array_agg(distinct m.user_id), '{}'::uuid[]) into v_managers
    from (
      select ur.user_id from public.user_roles ur
      where ur.estate_id = v_estate_id and ur.revoked_at is null
        and ur.role in ('sekretaris', 'ketua_rw', 'super_admin')
      union
      select v_asset.pic_user_id where v_asset.pic_user_id is not null
    ) m
    where m.user_id <> v_user_id;
    perform private.notify_users(
      v_estate_id, v_managers, 'loan',
      'Peminjaman ' || v_asset.name || ' menunggu persetujuan',
      left(btrim(p_purpose), 140),
      '/admin/aset',
      jsonb_build_object('asset_loan_id', v_loan.id)
    );
  end if;
  return v_loan.id;
end;
$$;
