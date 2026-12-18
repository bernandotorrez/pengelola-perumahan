-- T1.33 / D63: board members register resident accounts; the resident sets the password through a one-time link.
--
-- Flow: prepare_resident_registration (caller) -> Edge Function creates the auth user with a throw-away password
-- -> finish_resident_registration (caller) creates the verified household and issues the activation token ->
-- the board member sends the link over WhatsApp -> the resident opens it, the Edge Function resident-activate
-- consumes the token and sets the password with the service role.
--
-- Only the SHA-256 hash of a token is stored. The plaintext leaves the database exactly once, in the return value
-- of the issuing function.

create table private.resident_registrations_pending (
  email text primary key,
  nonce uuid not null unique default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  inviter_id uuid not null references auth.users(id),
  full_name text not null,
  phone text not null,
  occupancy public.household_occupancy not null,
  expires_at timestamptz not null default now() + interval '10 minutes'
);
alter table private.resident_registrations_pending enable row level security;
revoke all on private.resident_registrations_pending from public, anon, authenticated;

create table private.resident_activations (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  unit_id uuid not null references public.units(id),
  rt_id uuid not null references public.rts(id),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz
);
create index resident_activations_user_idx on private.resident_activations (user_id);
create index resident_activations_estate_idx on private.resident_activations (estate_id);
alter table private.resident_activations enable row level security;
revoke all on private.resident_activations from public, anon, authenticated;

-- Who may register or re-issue for a unit: the verifiers of its household (Admin Sistem, or the Ketua RT of the
-- unit's RT), with fresh role checks and aal2. Mirrors verify_household.
create function private.assert_resident_registrar(p_estate_id uuid, p_rt_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or private.estate_id() is distinct from p_estate_id
    or not (private.has_role_fresh('super_admin') or private.is_rt_head_of_fresh(p_rt_id))
  then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
end;
$$;

-- Replaces any open link of the account and returns the new plaintext token (shown once).
create function private.issue_resident_activation(
  p_estate_id uuid, p_user_id uuid, p_unit_id uuid, p_rt_id uuid, p_created_by uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  v_expires timestamptz := now() + interval '72 hours';
begin
  update private.resident_activations set revoked_at = now()
    where user_id = p_user_id and used_at is null and revoked_at is null;
  insert into private.resident_activations (estate_id, user_id, unit_id, rt_id, token_hash, created_by, expires_at)
  values (
    p_estate_id, p_user_id, p_unit_id, p_rt_id,
    encode(extensions.digest(v_token, 'sha256'), 'hex'), p_created_by, v_expires
  );
  return jsonb_build_object('token', v_token, 'expires_at', v_expires);
end;
$$;

create function public.prepare_resident_registration(
  p_unit_id uuid, p_email text, p_full_name text, p_phone text, p_occupancy public.household_occupancy
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_unit record;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name text := trim(coalesce(p_full_name, ''));
  v_nonce uuid;
begin
  if v_estate_id is null or not (private.has_role_fresh('super_admin') or private.has_role_fresh('ketua_rt')) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select id, estate_id, rt_id into v_unit
    from public.units where id = p_unit_id and estate_id = v_estate_id for update;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  perform private.assert_resident_registrar(v_unit.estate_id, v_unit.rt_id);

  if char_length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or char_length(v_name) not between 2 and 120
    or p_phone is null or p_phone !~ '^62[0-9]{8,13}$'
    or p_occupancy is null
  then
    raise exception 'resident.invalid_registration' using errcode = '22023';
  end if;

  if exists (select 1 from auth.users where lower(email) = v_email and deleted_at is null) then
    raise exception 'resident.email_exists' using errcode = '23505';
  end if;
  if exists (
    select 1 from public.households
    where unit_id = p_unit_id and status in ('pending_verification', 'verified')
  ) then
    raise exception 'resident.unit_has_household' using errcode = 'P0001';
  end if;

  delete from private.resident_registrations_pending where expires_at <= now();
  delete from private.resident_registrations_pending where email = v_email and inviter_id = auth.uid();
  begin
    insert into private.resident_registrations_pending (email, estate_id, unit_id, inviter_id, full_name, phone, occupancy)
    values (v_email, v_estate_id, p_unit_id, auth.uid(), v_name, p_phone, p_occupancy)
    returning nonce into v_nonce;
  exception when unique_violation then
    raise exception 'resident.registration_pending' using errcode = '23505';
  end;
  return v_nonce;
end;
$$;

create function public.finish_resident_registration(p_nonce uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reg private.resident_registrations_pending%rowtype;
  v_unit record;
  v_hh_id uuid := gen_random_uuid();
  v_issued jsonb;
begin
  select * into v_reg from private.resident_registrations_pending
    where nonce = p_nonce and inviter_id = auth.uid() and expires_at > now() for update;
  if not found then
    raise exception 'resident.registration_expired' using errcode = 'P0001';
  end if;

  select id, estate_id, rt_id, label into v_unit from public.units where id = v_reg.unit_id for update;
  perform private.assert_resident_registrar(v_unit.estate_id, v_unit.rt_id);

  -- The account must be the one the Edge Function just created for this registration.
  if not exists (
    select 1 from auth.users u
    where u.id = p_user_id and lower(u.email) = v_reg.email and u.deleted_at is null
      and u.raw_user_meta_data ->> 'resident_registration_nonce' = p_nonce::text
  ) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.households
    where unit_id = v_unit.id and status in ('pending_verification', 'verified')
  ) then
    raise exception 'resident.unit_has_household' using errcode = 'P0001';
  end if;

  update public.profiles set estate_id = v_reg.estate_id, full_name = v_reg.full_name, phone = v_reg.phone,
      updated_at = now()
    where id = p_user_id and estate_id is null;
  if not found then
    raise exception 'resident.email_exists' using errcode = '23505';
  end if;

  insert into public.households (id, estate_id, unit_id, rt_id, status, occupancy, move_in_date, submitted_by)
  values (v_hh_id, v_unit.estate_id, v_unit.id, v_unit.rt_id, 'pending_verification', v_reg.occupancy,
    current_date, p_user_id);
  perform private.insert_household_members(
    v_unit.estate_id, v_hh_id, v_unit.id, v_unit.rt_id, p_user_id,
    jsonb_build_array(jsonb_build_object(
      'full_name', v_reg.full_name, 'relationship', 'head', 'phone', v_reg.phone
    ))
  );
  -- The registrar is a verifier, so the household is approved in the same step (reuses every verify rule).
  perform public.verify_household(v_hh_id, 'approve');

  delete from private.resident_registrations_pending where email = v_reg.email;
  v_issued := private.issue_resident_activation(v_unit.estate_id, p_user_id, v_unit.id, v_unit.rt_id, auth.uid());

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (v_unit.estate_id, auth.uid(), 'rpc:register_resident', 'households', v_hh_id,
    jsonb_build_object('unit_label', v_unit.label, 'user_id', p_user_id));
  return v_issued || jsonb_build_object('user_id', p_user_id);
end;
$$;

create function public.reissue_resident_activation(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_act private.resident_activations%rowtype;
  v_issued jsonb;
begin
  select * into v_act from private.resident_activations
    where user_id = p_user_id order by created_at desc limit 1 for update;
  if not found or v_act.estate_id is distinct from private.estate_id() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  perform private.assert_resident_registrar(v_act.estate_id, v_act.rt_id);
  if exists (select 1 from private.resident_activations where user_id = p_user_id and used_at is not null) then
    raise exception 'resident.already_active' using errcode = 'P0001';
  end if;

  v_issued := private.issue_resident_activation(v_act.estate_id, p_user_id, v_act.unit_id, v_act.rt_id, auth.uid());
  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (v_act.estate_id, auth.uid(), 'rpc:reissue_resident_activation', 'profiles', p_user_id, '{}'::jsonb);
  return v_issued;
end;
$$;

create function public.list_pending_resident_activations()
returns table (user_id uuid, full_name text, phone text, unit_label text, expires_at timestamptz, expired boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
begin
  if v_estate_id is null or not (private.has_role_fresh('super_admin') or private.has_role_fresh('ketua_rt')) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  return query
    select a.user_id, p.full_name, p.phone, u.label, a.expires_at, a.expires_at <= now()
    from (
      select distinct on (ra.user_id) ra.user_id, ra.unit_id, ra.rt_id, ra.expires_at
      from private.resident_activations ra
      where ra.estate_id = v_estate_id
        and not exists (
          select 1 from private.resident_activations used
          where used.user_id = ra.user_id and used.used_at is not null
        )
      order by ra.user_id, ra.created_at desc
    ) a
    join public.profiles p on p.id = a.user_id
    join public.units u on u.id = a.unit_id
    where private.has_role_fresh('super_admin') or private.is_rt_head_of_fresh(a.rt_id)
    order by u.label, p.full_name;
end;
$$;

-- Public activation (Edge Function resident-activate, service role only).
create function private.activation_rate_limited(p_ip text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hits integer;
begin
  insert into private.rate_limits (key, window_start, count)
  values ('resident_activate:' || coalesce(nullif(p_ip, ''), 'anon'), date_trunc('minute', now()), 1)
  on conflict (key, window_start) do update set count = private.rate_limits.count + 1
  returning count into v_hits;
  return v_hits > 20;
end;
$$;

create function public.peek_resident_activation(p_token_hash text, p_ip text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.activation_rate_limited(p_ip) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('status', 'invalid');
  end if;
  if exists (
    select 1 from private.resident_activations
    where token_hash = p_token_hash and used_at is null and revoked_at is null and expires_at > now()
  ) then
    return jsonb_build_object('status', 'ok');
  end if;
  return jsonb_build_object('status', 'invalid');
end;
$$;

create function public.consume_resident_activation(p_token_hash text, p_consent_version text, p_ip text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_email text;
begin
  if private.activation_rate_limited(p_ip) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
    or p_consent_version is null or char_length(p_consent_version) not between 1 and 40
  then
    return jsonb_build_object('status', 'invalid');
  end if;

  update private.resident_activations set used_at = now()
    where token_hash = p_token_hash and used_at is null and revoked_at is null and expires_at > now()
    returning user_id into v_user_id;
  if v_user_id is null then
    return jsonb_build_object('status', 'invalid');
  end if;

  select email into v_email from auth.users where id = v_user_id and deleted_at is null;
  if v_email is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  update public.profiles set privacy_consent_version = p_consent_version, privacy_consent_at = now(),
      updated_at = now()
    where id = v_user_id;
  return jsonb_build_object('status', 'ok', 'user_id', v_user_id, 'email', v_email);
end;
$$;

-- Re-opens a consumed token when setting the password failed (for example a weak password), so the resident can retry.
create function public.release_resident_activation(p_token_hash text)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.resident_activations set used_at = null
    where token_hash = p_token_hash and used_at is not null and revoked_at is null and expires_at > now();
$$;

revoke all on function private.assert_resident_registrar(uuid, uuid),
  private.issue_resident_activation(uuid, uuid, uuid, uuid, uuid),
  private.activation_rate_limited(text) from public, anon, authenticated;
revoke all on function public.prepare_resident_registration(uuid, text, text, text, public.household_occupancy),
  public.finish_resident_registration(uuid, uuid), public.reissue_resident_activation(uuid),
  public.list_pending_resident_activations(), public.peek_resident_activation(text, text),
  public.consume_resident_activation(text, text, text), public.release_resident_activation(text)
  from public, anon, authenticated;
grant execute on function public.prepare_resident_registration(uuid, text, text, text, public.household_occupancy),
  public.finish_resident_registration(uuid, uuid), public.reissue_resident_activation(uuid),
  public.list_pending_resident_activations() to authenticated;
grant execute on function public.peek_resident_activation(text, text),
  public.consume_resident_activation(text, text, text), public.release_resident_activation(text) to service_role;
