-- Migration 001600: Family self-service & household member invites (docs/07 §2.1, T1.06)

create or replace function private.can_manage_household(p_household_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hh record;
begin
  select id, estate_id, rt_id, head_resident_id, submitted_by
  into v_hh
  from public.households
  where id = p_household_id;

  if v_hh.id is null or v_hh.estate_id <> private.estate_id() then
    return false;
  end if;

  if (v_hh.id = private.my_household_id() and private.is_household_head())
     or v_hh.submitted_by = auth.uid() then
    return true;
  end if;

  if (private.is_rt_head_of_fresh(v_hh.rt_id) or private.has_role_fresh('super_admin'))
     and private.aal2() then
    return true;
  end if;

  return false;
end;
$$;

create or replace function public.update_household(p_household_id uuid, p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hh record;
  v_delegate_id uuid;
  v_birth date;
  v_is_active boolean;
begin
  if not private.can_manage_household(p_household_id) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select * into v_hh from public.households where id = p_household_id for update;

  if p_patch ? 'voting_delegate_resident_id' then
    v_delegate_id := nullif(p_patch ->> 'voting_delegate_resident_id', '')::uuid;
    if v_delegate_id is not null then
      select birth_date, is_active into v_birth, v_is_active
      from public.residents
      where id = v_delegate_id and household_id = p_household_id;

      if not found or not v_is_active then
        raise exception 'common.not_found' using errcode = 'P0001';
      end if;

      if v_birth is not null and v_birth > (current_date - interval '17 years')::date then
        raise exception 'household.delegate_not_adult' using errcode = 'P0001';
      end if;
    end if;

    update public.households
    set voting_delegate_resident_id = v_delegate_id,
        updated_at = now()
    where id = p_household_id;
  end if;

  if p_patch ? 'occupancy' then
    update public.households
    set occupancy = (p_patch ->> 'occupancy')::public.household_occupancy,
        updated_at = now()
    where id = p_household_id;
  end if;

  if p_patch ? 'move_in_date' then
    update public.households
    set move_in_date = nullif(p_patch ->> 'move_in_date', '')::date,
        updated_at = now()
    where id = p_household_id;
  end if;
end;
$$;
revoke execute on function public.update_household(uuid, jsonb) from public, anon;
grant execute on function public.update_household(uuid, jsonb) to authenticated;

create or replace function public.upsert_resident(p_household_id uuid, p_resident jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hh record;
  v_res_id uuid := nullif(p_resident ->> 'id', '')::uuid;
  v_existing record;
  v_rel public.relationship;
  v_is_rt boolean;
begin
  if not private.can_manage_household(p_household_id) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select * into v_hh from public.households where id = p_household_id;
  v_is_rt := (private.is_rt_head_of_fresh(v_hh.rt_id) or private.has_role_fresh('super_admin'))
             and private.aal2();
  v_rel := (p_resident ->> 'relationship')::public.relationship;

  if v_res_id is not null then
    select * into v_existing
    from public.residents
    where id = v_res_id and household_id = p_household_id
    for update;

    if v_existing.id is null then
      raise exception 'common.not_found' using errcode = 'P0001';
    end if;

    if not v_is_rt and (v_existing.relationship = 'head' or v_rel = 'head') and v_existing.relationship <> v_rel then
      raise exception 'residents.head_change_requires_rt' using errcode = 'P0001';
    end if;

    update public.residents
    set full_name = coalesce(nullif(trim(p_resident ->> 'full_name'), ''), full_name),
        nickname = case when p_resident ? 'nickname' then nullif(trim(p_resident ->> 'nickname'), '') else nickname end,
        relationship = coalesce(v_rel, relationship),
        gender = case when p_resident ? 'gender' then nullif(p_resident ->> 'gender', '')::public.gender else gender end,
        birth_date = case when p_resident ? 'birth_date' then nullif(p_resident ->> 'birth_date', '')::date else birth_date end,
        phone = case when p_resident ? 'phone' then nullif(trim(p_resident ->> 'phone'), '') else phone end,
        occupation = case when p_resident ? 'occupation' then nullif(trim(p_resident ->> 'occupation'), '') else occupation end,
        residency_status = coalesce(nullif(p_resident ->> 'residency_status', '')::public.residency_status, residency_status),
        updated_at = now()
    where id = v_res_id;
  else
    if not v_is_rt and v_rel = 'head' then
      raise exception 'residents.head_change_requires_rt' using errcode = 'P0001';
    end if;

    insert into public.residents (
      estate_id, household_id, unit_id, rt_id, full_name, nickname,
      relationship, gender, birth_date, phone, occupation, residency_status, joined_at
    ) values (
      v_hh.estate_id,
      p_household_id,
      v_hh.unit_id,
      v_hh.rt_id,
      trim(coalesce(p_resident ->> 'full_name', '')),
      nullif(trim(coalesce(p_resident ->> 'nickname', '')), ''),
      v_rel,
      nullif(p_resident ->> 'gender', '')::public.gender,
      nullif(p_resident ->> 'birth_date', '')::date,
      nullif(trim(coalesce(p_resident ->> 'phone', '')), ''),
      nullif(trim(coalesce(p_resident ->> 'occupation', '')), ''),
      coalesce(nullif(p_resident ->> 'residency_status', '')::public.residency_status, 'permanent'),
      coalesce(nullif(p_resident ->> 'joined_at', '')::date, current_date)
    )
    returning id into v_res_id;
  end if;

  if p_resident ? 'nik' then
    perform private.upsert_resident_nik(v_res_id, p_resident ->> 'nik');
  end if;

  return v_res_id;
end;
$$;
revoke execute on function public.upsert_resident(uuid, jsonb) from public, anon;
grant execute on function public.upsert_resident(uuid, jsonb) to authenticated;

create or replace function public.deactivate_resident(
  p_resident_id uuid,
  p_left_at date default current_date,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res record;
begin
  select * into v_res from public.residents where id = p_resident_id for update;
  if v_res.id is null or not private.can_manage_household(v_res.household_id) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if v_res.relationship = 'head' and v_res.is_active then
    raise exception 'residents.head_change_requires_rt' using errcode = 'P0001';
  end if;

  update public.residents
  set is_active = false,
      left_at = coalesce(p_left_at, current_date),
      updated_at = now()
  where id = p_resident_id;

  if v_res.user_id is not null then
    update public.profiles
    set claims_version = claims_version + 1,
        updated_at = now()
    where id = v_res.user_id;
  end if;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (
    v_res.estate_id, auth.uid(), 'rpc:deactivate_resident', 'residents', p_resident_id,
    jsonb_build_object('left_at', coalesce(p_left_at, current_date), 'reason', p_reason)
  );
end;
$$;
revoke execute on function public.deactivate_resident(uuid, date, text) from public, anon;
grant execute on function public.deactivate_resident(uuid, date, text) to authenticated;

create or replace function public.mark_household_moved_out(
  p_household_id uuid,
  p_move_out_date date default current_date
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hh record;
  v_uids uuid[];
begin
  if not private.can_manage_household(p_household_id) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select * into v_hh from public.households where id = p_household_id for update;

  select coalesce(array_agg(distinct user_id), '{}'::uuid[])
  into v_uids
  from public.residents
  where household_id = p_household_id and user_id is not null;

  update public.households
  set status = 'moved_out',
      move_out_date = coalesce(p_move_out_date, current_date),
      updated_at = now()
  where id = p_household_id;

  update public.residents
  set is_active = false,
      left_at = coalesce(left_at, coalesce(p_move_out_date, current_date)),
      updated_at = now()
  where household_id = p_household_id and is_active = true;

  if not exists (
    select 1 from public.households
    where unit_id = v_hh.unit_id and status = 'verified' and id <> p_household_id
  ) then
    update public.units
    set occupancy_status = 'vacant',
        updated_at = now()
    where id = v_hh.unit_id;
  end if;

  update public.profiles
  set claims_version = claims_version + 1,
      updated_at = now()
  where id = any(v_uids);

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (
    v_hh.estate_id, auth.uid(), 'rpc:mark_household_moved_out', 'households', p_household_id,
    jsonb_build_object('move_out_date', coalesce(p_move_out_date, current_date))
  );
end;
$$;
revoke execute on function public.mark_household_moved_out(uuid, date) from public, anon;
grant execute on function public.mark_household_moved_out(uuid, date) to authenticated;

create or replace function public.create_household_invite(p_resident_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res record;
  v_token text;
  v_hash text;
begin
  select * into v_res from public.residents where id = p_resident_id for update;
  if v_res.id is null or not private.can_manage_household(v_res.household_id) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not v_res.is_active then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_res.user_id is not null then
    raise exception 'invite.resident_has_account' using errcode = 'P0001';
  end if;

  if v_res.birth_date is not null and v_res.birth_date > (current_date - interval '13 years')::date then
    raise exception 'invite.minimum_age_13' using errcode = 'P0001';
  end if;

  update public.household_invites
  set revoked_at = now()
  where resident_id = p_resident_id
    and used_at is null
    and revoked_at is null;

  v_token := replace(replace(encode(extensions.gen_random_bytes(24), 'base64'), '+', '-'), '/', '_');
  v_token := trim(trailing '=' from v_token);
  v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');

  insert into public.household_invites (estate_id, household_id, resident_id, token_hash, created_by)
  values (v_res.estate_id, v_res.household_id, p_resident_id, v_hash, auth.uid());

  return v_token;
end;
$$;
revoke execute on function public.create_household_invite(uuid) from public, anon;
grant execute on function public.create_household_invite(uuid) to authenticated;

create or replace function public.accept_household_invite(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_hash text;
  v_inv record;
  v_res record;
  v_profile_estate uuid;
begin
  if v_user_id is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  v_hash := encode(extensions.digest(trim(coalesce(p_token, '')), 'sha256'), 'hex');
  select * into v_inv
  from public.household_invites
  where token_hash = v_hash
  for update;

  if v_inv.id is null then
    raise exception 'invite.invalid_code' using errcode = 'P0001';
  end if;

  if v_inv.used_at is not null then
    raise exception 'invite.used' using errcode = 'P0001';
  end if;

  if v_inv.revoked_at is not null or v_inv.expires_at < now() then
    raise exception 'invite.expired' using errcode = 'P0001';
  end if;

  select * into v_res from public.residents where id = v_inv.resident_id for update;
  if v_res.id is null or not v_res.is_active then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_res.user_id is not null then
    raise exception 'invite.resident_has_account' using errcode = 'P0001';
  end if;

  select estate_id into v_profile_estate from public.profiles where id = v_user_id for update;
  if v_profile_estate is not null and v_profile_estate <> v_inv.estate_id then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  update public.residents
  set user_id = v_user_id,
      updated_at = now()
  where id = v_res.id;

  update public.household_invites
  set used_at = now(),
      used_by = v_user_id
  where id = v_inv.id;

  update public.profiles
  set estate_id = v_inv.estate_id,
      claims_version = claims_version + 1,
      updated_at = now()
  where id = v_user_id;
end;
$$;
revoke execute on function public.accept_household_invite(text) from public, anon;
grant execute on function public.accept_household_invite(text) to authenticated;
