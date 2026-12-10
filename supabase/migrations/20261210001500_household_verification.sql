-- Migration 001500: Ketua RT household verification & move-in activation (docs/07 §2.1, T1.05)

create or replace function public.verify_household(
  p_household_id uuid,
  p_decision text,
  p_reason text default null,
  p_replace_household_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_estate_id uuid := private.estate_id();
  v_hh record;
  v_user_ids uuid[];
  v_replace_id uuid;
begin
  if v_actor is null or v_estate_id is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select h.*, u.label as unit_label
  into v_hh
  from public.households h
  join public.units u on u.id = h.unit_id
  where h.id = p_household_id
  for update of h;

  if v_hh.id is null or v_hh.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not (private.is_rt_head_of_fresh(v_hh.rt_id) or private.has_role_fresh('super_admin')) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if v_hh.status <> 'pending_verification' then
    raise exception 'household.not_pending' using errcode = 'P0001';
  end if;

  if p_decision not in ('approve', 'reject') then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  if p_decision = 'reject' then
    if char_length(trim(coalesce(p_reason, ''))) < 5 then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;

    update public.households
    set status = 'rejected',
        rejection_reason = trim(p_reason),
        verified_by = v_actor,
        verified_at = now(),
        updated_at = now()
    where id = p_household_id;

    if v_hh.submitted_by is not null then
      perform private.notify_users(
        v_hh.estate_id,
        array[v_hh.submitted_by],
        'system',
        'Data keluarga perlu diperbaiki',
        'Ketua RT: ' || trim(p_reason),
        '/daftar/keluarga',
        jsonb_build_object('household_id', p_household_id)
      );
    end if;

    insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
    values (
      v_hh.estate_id, v_actor, 'rpc:verify_household:reject', 'households', p_household_id,
      jsonb_build_object('reason', trim(p_reason))
    );
    return;
  end if;

  -- Optional or requested replacement of prior verified household on the unit
  v_replace_id := p_replace_household_id;
  if v_replace_id is not null then
    update public.households
    set status = 'moved_out',
        move_out_date = coalesce(move_out_date, v_hh.move_in_date, current_date),
        updated_at = now()
    where id = v_replace_id
      and unit_id = v_hh.unit_id
      and status = 'verified';

    update public.residents
    set is_active = false,
        left_at = coalesce(left_at, v_hh.move_in_date, current_date),
        updated_at = now()
    where household_id = v_replace_id
      and is_active = true;

    update public.profiles p
    set claims_version = p.claims_version + 1,
        updated_at = now()
    from public.residents r
    where r.household_id = v_replace_id
      and r.user_id = p.id;
  end if;

  update public.households
  set status = 'verified',
      rejection_reason = null,
      verified_by = v_actor,
      verified_at = now(),
      updated_at = now()
  where id = p_household_id;

  update public.units
  set occupancy_status = case
        when v_hh.occupancy = 'tenant' then 'rented'::public.occupancy_status
        else 'owner_occupied'::public.occupancy_status
      end,
      updated_at = now()
  where id = v_hh.unit_id;

  select coalesce(array_agg(distinct u_id), '{}'::uuid[])
  into v_user_ids
  from (
    select v_hh.submitted_by as u_id where v_hh.submitted_by is not null
    union all
    select r.user_id from public.residents r
    where r.household_id = p_household_id and r.user_id is not null
  ) s;

  update public.profiles
  set claims_version = claims_version + 1,
      updated_at = now()
  where id = any(v_user_ids);

  perform private.notify_users(
    v_hh.estate_id,
    v_user_ids,
    'system',
    'Data keluarga terverifikasi',
    'Rumah ' || v_hh.unit_label || ' kini aktif di akun Anda.',
    '/keluarga',
    jsonb_build_object('household_id', p_household_id, 'refresh_claims', true)
  );

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (
    v_hh.estate_id, v_actor, 'rpc:verify_household:approve', 'households', p_household_id,
    jsonb_build_object('unit_label', v_hh.unit_label, 'replaced', v_replace_id)
  );
end;
$$;
revoke execute on function public.verify_household(uuid, text, text, uuid) from public, anon;
grant execute on function public.verify_household(uuid, text, text, uuid) to authenticated;
