-- Migration 001200: Unit invite code generation, audited redemption & rate-limit (docs/05 §4, 07 §2.1 & §3)

create table if not exists private.unit_claims (
  user_id uuid not null references auth.users(id) on delete cascade,
  unit_id uuid not null references public.units(id) on delete cascade,
  claimed_at timestamptz not null default now(),
  primary key (user_id, unit_id)
);

-- Unambiguous uppercase alphanumeric generator helper
create or replace function private.generate_invite_code_token(p_prefix text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := extensions.gen_random_bytes(8);
  v_part1 text := '';
  v_part2 text := '';
  v_i integer;
  v_idx integer;
begin
  for v_i in 0..3 loop
    v_idx := (get_byte(v_bytes, v_i) % length(v_alphabet)) + 1;
    v_part1 := v_part1 || substr(v_alphabet, v_idx, 1);
  end loop;
  for v_i in 4..7 loop
    v_idx := (get_byte(v_bytes, v_i) % length(v_alphabet)) + 1;
    v_part2 := v_part2 || substr(v_alphabet, v_idx, 1);
  end loop;
  return upper(p_prefix) || '-' || v_part1 || '-' || v_part2;
end;
$$;

create or replace function public.generate_unit_invite_code(p_unit_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_short_code text;
  v_unit record;
  v_plain text;
  v_norm text;
  v_hash text;
begin
  select u.id, u.estate_id, u.rt_id, u.label, e.short_code
  into v_unit
  from public.units u
  join public.estates e on e.id = u.estate_id
  where u.id = p_unit_id
  for update of u;

  if v_unit.id is null or v_unit.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not (private.has_role_fresh('super_admin') or private.is_rt_head_of_fresh(v_unit.rt_id)) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  v_short_code := coalesce(v_unit.short_code, 'KIR2');
  v_plain := private.generate_invite_code_token(v_short_code);
  v_norm := upper(regexp_replace(v_plain, '[^A-Za-z0-9]', '', 'g'));
  v_hash := encode(extensions.digest(v_norm, 'sha256'), 'hex');

  update public.units
  set invite_code_hash = v_hash,
      invite_code_created_at = now(),
      updated_at = now()
  where id = p_unit_id;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (
    v_estate_id,
    auth.uid(),
    'rpc:generate_unit_invite_code',
    'units',
    p_unit_id,
    jsonb_build_object('label', v_unit.label)
  );

  return v_plain;
end;
$$;
revoke execute on function public.generate_unit_invite_code(uuid) from public, anon;
grant execute on function public.generate_unit_invite_code(uuid) to authenticated;

create or replace function public.redeem_unit_invite_code(p_code text, p_ip inet default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_norm text;
  v_hash text;
  v_failures integer;
  v_unit record;
  v_profile_estate uuid;
  v_has_hh boolean;
begin
  if v_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'common.forbidden');
  end if;

  select count(*)::integer into v_failures
  from public.invite_attempts ia
  where ia.success = false
    and ia.attempted_at > now() - interval '15 minutes'
    and (
      ia.user_id = v_user_id
      or (p_ip is not null and ia.ip = p_ip)
    );

  if v_failures >= 5 then
    return jsonb_build_object('ok', false, 'error', 'invite.locked');
  end if;

  v_norm := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if char_length(v_norm) < 6 then
    insert into public.invite_attempts (user_id, ip, success)
    values (v_user_id, p_ip, false);
    return jsonb_build_object('ok', false, 'error', 'invite.invalid_code');
  end if;

  v_hash := encode(extensions.digest(v_norm, 'sha256'), 'hex');

  select u.id, u.estate_id, u.label, u.invite_code_created_at, rt.number as rt_number
  into v_unit
  from public.units u
  join public.rts rt on rt.id = u.rt_id
  where u.invite_code_hash = v_hash
  for update of u;

  if v_unit.id is null then
    insert into public.invite_attempts (user_id, ip, success)
    values (v_user_id, p_ip, false);
    return jsonb_build_object('ok', false, 'error', 'invite.invalid_code');
  end if;

  if v_unit.invite_code_created_at is not null
     and v_unit.invite_code_created_at < now() - interval '90 days' then
    return jsonb_build_object('ok', false, 'error', 'invite.expired');
  end if;

  select estate_id into v_profile_estate
  from public.profiles
  where id = v_user_id
  for update;

  if v_profile_estate is not null and v_profile_estate <> v_unit.estate_id then
    insert into public.invite_attempts (user_id, ip, success)
    values (v_user_id, p_ip, false);
    return jsonb_build_object('ok', false, 'error', 'common.forbidden');
  end if;

  update public.profiles
  set estate_id = v_unit.estate_id,
      claims_version = claims_version + 1,
      updated_at = now()
  where id = v_user_id;

  insert into private.unit_claims (user_id, unit_id)
  values (v_user_id, v_unit.id)
  on conflict (user_id, unit_id) do update set claimed_at = now();

  insert into public.invite_attempts (user_id, ip, success)
  values (v_user_id, p_ip, true);

  select exists (
    select 1 from public.households h
    where h.unit_id = v_unit.id and h.status = 'verified'
  ) into v_has_hh;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (
    v_unit.estate_id,
    v_user_id,
    'rpc:redeem_unit_invite_code',
    'units',
    v_unit.id,
    jsonb_build_object('label', v_unit.label)
  );

  return jsonb_build_object(
    'ok', true,
    'unit_id', v_unit.id,
    'unit_label', v_unit.label,
    'rt_number', v_unit.rt_number,
    'has_active_household', v_has_hh
  );
end;
$$;
revoke execute on function public.redeem_unit_invite_code(text, inet) from public, anon;
grant execute on function public.redeem_unit_invite_code(text, inet) to authenticated;

-- Helper read RPC for onboarding wizard to see caller's redeemed unit claims
create or replace function public.list_my_unit_claims()
returns table (
  unit_id uuid,
  unit_label text,
  rt_number smallint
)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id as unit_id, u.label as unit_label, rt.number as rt_number
  from private.unit_claims uc
  join public.units u on u.id = uc.unit_id
  join public.rts rt on rt.id = u.rt_id
  where uc.user_id = auth.uid()
  order by uc.claimed_at desc;
$$;
revoke execute on function public.list_my_unit_claims() from public, anon;
grant execute on function public.list_my_unit_claims() to authenticated;
