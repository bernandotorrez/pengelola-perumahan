-- Migration 001300: Household onboarding wizard RPCs & core identity Vault encryption helpers (T1.03)

create or replace function private.get_identity_keys()
returns table (
  enc_key text,
  hmac_key text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_maint text;
  v_suffix text;
  v_enc text;
  v_hmac text;
begin
  select trim(both '"' from coalesce(value::text, 'false'))
  into v_maint
  from public.app_config
  where key = 'identity_maintenance';

  if coalesce(v_maint, 'false') = 'true' then
    raise exception 'identity.maintenance' using errcode = 'P0001';
  end if;

  select trim(both '"' from coalesce(value::text, ''))
  into v_suffix
  from public.app_config
  where key = 'identity_key_version';

  v_suffix := coalesce(v_suffix, '');

  select decrypted_secret into v_enc
  from vault.decrypted_secrets
  where name = 'identity_encryption_key' || v_suffix
  limit 1;

  select decrypted_secret into v_hmac
  from vault.decrypted_secrets
  where name = 'identity_hmac_key' || v_suffix
  limit 1;

  if v_enc is null or v_hmac is null then
    raise exception 'identity.keys_missing' using errcode = 'P0001';
  end if;

  return query select v_enc, v_hmac;
end;
$$;

create or replace function private.mask_16digit(p_val text)
returns text
language sql
immutable
as $$
  select left(p_val, 4) || '••••••••' || right(p_val, 4)
$$;

create or replace function private.upsert_resident_nik(p_resident_id uuid, p_nik text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean text := nullif(trim(coalesce(p_nik, '')), '');
  v_keys record;
  v_masked text;
  v_is_active boolean;
begin
  if v_clean is null then
    delete from private.resident_identities where resident_id = p_resident_id;
    update public.residents
    set nik_masked = null, updated_at = now()
    where id = p_resident_id;
    return null;
  end if;

  if v_clean !~ '^[0-9]{16}$' then
    raise exception 'identity.invalid_format' using errcode = 'P0001';
  end if;

  select enc_key, hmac_key into v_keys from private.get_identity_keys();
  select is_active into v_is_active from public.residents where id = p_resident_id;
  v_masked := private.mask_16digit(v_clean);

  begin
    insert into private.resident_identities (resident_id, nik_enc, nik_hash, is_active, updated_at)
    values (
      p_resident_id,
      extensions.pgp_sym_encrypt(v_clean, v_keys.enc_key, 'cipher-algo=aes256'),
      encode(extensions.hmac(v_clean, v_keys.hmac_key, 'sha256'), 'hex'),
      coalesce(v_is_active, true),
      now()
    )
    on conflict (resident_id) do update
      set nik_enc = excluded.nik_enc,
          nik_hash = excluded.nik_hash,
          is_active = excluded.is_active,
          updated_at = now();
  exception when unique_violation then
    raise exception 'residents.nik_duplicate' using errcode = '23505';
  end;

  update public.residents
  set nik_masked = v_masked, updated_at = now()
  where id = p_resident_id;

  return v_masked;
end;
$$;

create or replace function private.upsert_household_kk(p_household_id uuid, p_kk text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean text := nullif(trim(coalesce(p_kk, '')), '');
  v_keys record;
  v_masked text;
  v_active boolean;
begin
  if v_clean is null then
    delete from private.household_identities where household_id = p_household_id;
    update public.households
    set kk_number_masked = null, updated_at = now()
    where id = p_household_id;
    return null;
  end if;

  if v_clean !~ '^[0-9]{16}$' then
    raise exception 'identity.invalid_format' using errcode = 'P0001';
  end if;

  select enc_key, hmac_key into v_keys from private.get_identity_keys();
  select (status in ('pending_verification', 'verified'))
  into v_active
  from public.households
  where id = p_household_id;

  v_masked := private.mask_16digit(v_clean);

  begin
    insert into private.household_identities (household_id, kk_enc, kk_hash, is_active, updated_at)
    values (
      p_household_id,
      extensions.pgp_sym_encrypt(v_clean, v_keys.enc_key, 'cipher-algo=aes256'),
      encode(extensions.hmac(v_clean, v_keys.hmac_key, 'sha256'), 'hex'),
      coalesce(v_active, true),
      now()
    )
    on conflict (household_id) do update
      set kk_enc = excluded.kk_enc,
          kk_hash = excluded.kk_hash,
          is_active = excluded.is_active,
          updated_at = now();
  exception when unique_violation then
    raise exception 'households.kk_duplicate' using errcode = '23505';
  end;

  update public.households
  set kk_number_masked = v_masked, updated_at = now()
  where id = p_household_id;

  return v_masked;
end;
$$;

create or replace function private.insert_household_members(
  p_estate_id uuid,
  p_household_id uuid,
  p_unit_id uuid,
  p_rt_id uuid,
  p_submitter_id uuid,
  p_members jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_head_count integer := 0;
  v_head_res_id uuid;
  v_res_id uuid;
  v_rel public.relationship;
  v_phone text;
  v_nik text;
begin
  if p_members is null or jsonb_typeof(p_members) <> 'array' or jsonb_array_length(p_members) = 0 then
    raise exception 'household.head_required' using errcode = 'P0001';
  end if;

  for v_item in select * from jsonb_array_elements(p_members) loop
    v_rel := (v_item ->> 'relationship')::public.relationship;
    v_phone := nullif(trim(coalesce(v_item ->> 'phone', '')), '');
    v_nik := nullif(trim(coalesce(v_item ->> 'nik', '')), '');

    insert into public.residents (
      estate_id,
      household_id,
      unit_id,
      rt_id,
      user_id,
      full_name,
      relationship,
      gender,
      birth_date,
      phone,
      occupation,
      residency_status,
      is_active,
      joined_at
    ) values (
      p_estate_id,
      p_household_id,
      p_unit_id,
      p_rt_id,
      case when v_rel = 'head' then p_submitter_id else null end,
      trim(coalesce(v_item ->> 'full_name', '')),
      v_rel,
      nullif(v_item ->> 'gender', '')::public.gender,
      nullif(v_item ->> 'birth_date', '')::date,
      v_phone,
      nullif(trim(coalesce(v_item ->> 'occupation', '')), ''),
      coalesce(nullif(v_item ->> 'residency_status', '')::public.residency_status, 'permanent'),
      true,
      current_date
    )
    returning id into v_res_id;

    if v_rel = 'head' then
      v_head_count := v_head_count + 1;
      v_head_res_id := v_res_id;
    end if;

    if v_nik is not null then
      perform private.upsert_resident_nik(v_res_id, v_nik);
    end if;
  end loop;

  if v_head_count <> 1 then
    raise exception 'household.head_required' using errcode = 'P0001';
  end if;

  update public.households
  set head_resident_id = v_head_res_id,
      updated_at = now()
  where id = p_household_id;

  return v_head_res_id;
end;
$$;

create or replace function public.submit_household(
  p_unit_id uuid,
  p_occupancy public.household_occupancy,
  p_move_in_date date,
  p_members jsonb,
  p_kk_number text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_unit record;
  v_profile_estate uuid;
  v_hh_id uuid;
  v_rt_heads uuid[];
begin
  if v_user_id is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select estate_id into v_profile_estate from public.profiles where id = v_user_id;

  select id, estate_id, rt_id, label into v_unit
  from public.units
  where id = p_unit_id;

  if v_unit.id is null or v_profile_estate is distinct from v_unit.estate_id then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not exists (
    select 1 from private.unit_claims uc
    where uc.user_id = v_user_id and uc.unit_id = p_unit_id
  ) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.households h
    where h.unit_id = p_unit_id
      and h.submitted_by = v_user_id
      and h.status in ('pending_verification', 'verified')
  ) then
    raise exception 'household.already_pending' using errcode = 'P0001';
  end if;

  insert into public.households (
    estate_id, unit_id, rt_id, status, occupancy, move_in_date, submitted_by
  ) values (
    v_unit.estate_id, v_unit.id, v_unit.rt_id, 'pending_verification', p_occupancy, p_move_in_date, v_user_id
  )
  returning id into v_hh_id;

  perform private.insert_household_members(
    v_unit.estate_id, v_hh_id, v_unit.id, v_unit.rt_id, v_user_id, p_members
  );

  if nullif(trim(coalesce(p_kk_number, '')), '') is not null then
    perform private.upsert_household_kk(v_hh_id, p_kk_number);
  end if;

  select coalesce(array_agg(ur.user_id), '{}'::uuid[])
  into v_rt_heads
  from public.user_roles ur
  where ur.estate_id = v_unit.estate_id
    and ur.role = 'ketua_rt'
    and ur.rt_id = v_unit.rt_id
    and ur.revoked_at is null;

  perform private.notify_users(
    v_unit.estate_id,
    v_rt_heads,
    'system',
    'KK baru menunggu verifikasi — ' || v_unit.label,
    'Pengajuan data keluarga baru siap diperiksa di panel verifikasi.',
    '/admin/warga/verifikasi',
    jsonb_build_object('household_id', v_hh_id, 'unit_label', v_unit.label)
  );

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (
    v_unit.estate_id,
    v_user_id,
    'rpc:submit_household',
    'households',
    v_hh_id,
    jsonb_build_object('unit_label', v_unit.label, 'occupancy', p_occupancy)
  );

  return v_hh_id;
end;
$$;
revoke execute on function public.submit_household(uuid, public.household_occupancy, date, jsonb, text) from public, anon;
grant execute on function public.submit_household(uuid, public.household_occupancy, date, jsonb, text) to authenticated;

create or replace function public.resubmit_household(
  p_household_id uuid,
  p_occupancy public.household_occupancy,
  p_move_in_date date,
  p_members jsonb,
  p_kk_number text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_hh record;
  v_unit_label text;
  v_rt_heads uuid[];
begin
  if v_user_id is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select h.*, u.label as unit_label
  into v_hh
  from public.households h
  join public.units u on u.id = h.unit_id
  where h.id = p_household_id
  for update of h;

  if v_hh.id is null or v_hh.submitted_by <> v_user_id then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if v_hh.status <> 'rejected' then
    raise exception 'household.not_rejected' using errcode = 'P0001';
  end if;

  v_unit_label := v_hh.unit_label;

  update public.households
  set head_resident_id = null,
      voting_delegate_resident_id = null,
      status = 'pending_verification',
      occupancy = p_occupancy,
      move_in_date = p_move_in_date,
      rejection_reason = null,
      updated_at = now()
  where id = p_household_id;

  delete from private.resident_identities
  where resident_id in (select id from public.residents where household_id = p_household_id);

  delete from public.residents where household_id = p_household_id;

  perform private.insert_household_members(
    v_hh.estate_id, p_household_id, v_hh.unit_id, v_hh.rt_id, v_user_id, p_members
  );

  if p_kk_number is not null then
    perform private.upsert_household_kk(p_household_id, p_kk_number);
  end if;

  select coalesce(array_agg(ur.user_id), '{}'::uuid[])
  into v_rt_heads
  from public.user_roles ur
  where ur.estate_id = v_hh.estate_id
    and ur.role = 'ketua_rt'
    and ur.rt_id = v_hh.rt_id
    and ur.revoked_at is null;

  perform private.notify_users(
    v_hh.estate_id,
    v_rt_heads,
    'system',
    'Perbaikan KK menunggu verifikasi — ' || v_unit_label,
    'Warga mengirim ulang data keluarga setelah perbaikan.',
    '/admin/warga/verifikasi',
    jsonb_build_object('household_id', p_household_id)
  );
end;
$$;
revoke execute on function public.resubmit_household(uuid, public.household_occupancy, date, jsonb, text) from public, anon;
grant execute on function public.resubmit_household(uuid, public.household_occupancy, date, jsonb, text) to authenticated;
