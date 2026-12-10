-- Migration 001700: Unit owners (landlord) and billing_party management (T1.08)

create or replace function public.upsert_unit_owner(
  p_unit_id uuid,
  p_full_name text,
  p_phone text default null,
  p_email text default null,
  p_user_id uuid default null,
  p_billing_party public.billing_party default 'owner'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_unit record;
  v_old_uid uuid;
  v_owner_id uuid;
begin
  if auth.uid() is null or v_estate_id is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select id, estate_id, rt_id, label into v_unit
  from public.units
  where id = p_unit_id
  for update;

  if v_unit.id is null or v_unit.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not (private.has_role_fresh('super_admin') or private.is_rt_head_of_fresh(v_unit.rt_id)) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if char_length(trim(coalesce(p_full_name, ''))) < 2 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select user_id into v_old_uid
  from public.unit_owners
  where unit_id = p_unit_id and is_primary = true and until is null
  limit 1;

  update public.unit_owners
  set is_primary = false,
      until = current_date,
      updated_at = now()
  where unit_id = p_unit_id
    and is_primary = true
    and until is null;

  insert into public.unit_owners (
    estate_id, unit_id, full_name, phone, email, user_id, is_primary, since
  ) values (
    v_estate_id,
    p_unit_id,
    trim(p_full_name),
    nullif(trim(coalesce(p_phone, '')), ''),
    nullif(trim(coalesce(p_email, '')), ''),
    p_user_id,
    true,
    current_date
  )
  returning id into v_owner_id;

  update public.units
  set billing_party = p_billing_party,
      updated_at = now()
  where id = p_unit_id;

  if v_old_uid is not null then
    update public.profiles set claims_version = claims_version + 1, updated_at = now()
    where id = v_old_uid;
  end if;

  if p_user_id is not null then
    update public.profiles
    set estate_id = coalesce(estate_id, v_estate_id),
        claims_version = claims_version + 1,
        updated_at = now()
    where id = p_user_id;
  end if;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (
    v_estate_id,
    auth.uid(),
    'rpc:upsert_unit_owner',
    'unit_owners',
    v_owner_id,
    jsonb_build_object('unit_label', v_unit.label, 'billing_party', p_billing_party)
  );

  return v_owner_id;
end;
$$;
revoke execute on function public.upsert_unit_owner(uuid, text, text, text, uuid, public.billing_party) from public, anon;
grant execute on function public.upsert_unit_owner(uuid, text, text, text, uuid, public.billing_party) to authenticated;

create or replace function public.update_unit_billing_party(
  p_unit_id uuid,
  p_billing_party public.billing_party
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_unit record;
begin
  select id, estate_id, rt_id, label into v_unit
  from public.units
  where id = p_unit_id
  for update;

  if v_unit.id is null or v_unit.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not (private.has_role_fresh('super_admin') or private.is_rt_head_of_fresh(v_unit.rt_id)) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  update public.units
  set billing_party = p_billing_party,
      updated_at = now()
  where id = p_unit_id;
end;
$$;
revoke execute on function public.update_unit_billing_party(uuid, public.billing_party) from public, anon;
grant execute on function public.update_unit_billing_party(uuid, public.billing_party) to authenticated;
