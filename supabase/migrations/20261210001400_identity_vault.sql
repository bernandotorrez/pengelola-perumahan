-- Migration 001400: Sensitive access logs, audited JSONB identity reveal RPCs & key rotation (docs/05 §5, 07 §2.1, T1.04)

create table public.sensitive_access_logs (
  id bigint generated always as identity primary key,
  estate_id uuid not null,
  actor_id uuid not null,
  resident_id uuid,
  household_id uuid,
  field text not null check (field in ('nik', 'kk_number')),
  reason_code text not null check (reason_code in ('cover_letter', 'data_verification', 'kelurahan_request', 'other')),
  reason_text text,
  success boolean not null,
  failure_reason text,
  ip inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index sensitive_access_logs_estate_time_idx on public.sensitive_access_logs (estate_id, created_at desc);
create index sensitive_access_logs_resident_idx on public.sensitive_access_logs (resident_id);
create index sensitive_access_logs_actor_idx on public.sensitive_access_logs (actor_id, created_at desc);
alter table public.sensitive_access_logs enable row level security;
alter table public.sensitive_access_logs force row level security;
revoke all on table public.sensitive_access_logs from anon, authenticated;
grant select on table public.sensitive_access_logs to authenticated;

create policy sensitive_access_logs_select on public.sensitive_access_logs
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (
      ((select private.has_role('super_admin')) and (select private.aal2()))
      or (
        (select private.has_role('ketua_rt'))
        and (select private.aal2())
        and (
          actor_id = (select auth.uid())
          or exists (
            select 1 from public.residents r
            where r.id = resident_id and r.rt_id = any((select private.rt_scopes())::uuid[])
          )
          or exists (
            select 1 from public.households h
            where h.id = household_id and h.rt_id = any((select private.rt_scopes())::uuid[])
          )
        )
      )
      or household_id = (select private.my_household_id())
    )
  );

-- Immutability triggers on audit tables
drop trigger if exists audit_logs_prevent_delete on public.audit_logs;
create trigger audit_logs_prevent_delete
  before delete or update on public.audit_logs
  for each row execute function private.prevent_delete();

drop trigger if exists sensitive_access_logs_prevent_delete on public.sensitive_access_logs;
create trigger sensitive_access_logs_prevent_delete
  before delete or update on public.sensitive_access_logs
  for each row execute function private.prevent_delete();

create or replace function public.set_resident_identity(p_resident_id uuid, p_nik text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_res record;
  v_is_head boolean;
  v_is_rt boolean;
begin
  if v_user_id is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select r.id, r.estate_id, r.household_id, r.rt_id, h.head_resident_id, h.submitted_by
  into v_res
  from public.residents r
  join public.households h on h.id = r.household_id
  where r.id = p_resident_id;

  if v_res.id is null or v_res.estate_id <> private.estate_id() then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  v_is_head := (
    (v_res.household_id = private.my_household_id() and private.is_household_head())
    or v_res.submitted_by = v_user_id
  );
  v_is_rt := private.is_rt_head_of_fresh(v_res.rt_id) and private.aal2();

  if not (v_is_head or v_is_rt) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  return private.upsert_resident_nik(p_resident_id, p_nik);
end;
$$;
revoke execute on function public.set_resident_identity(uuid, text) from public, anon;
grant execute on function public.set_resident_identity(uuid, text) to authenticated;

create or replace function public.set_household_kk_number(p_household_id uuid, p_kk text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_hh record;
  v_is_head boolean;
  v_is_rt boolean;
begin
  if v_user_id is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select id, estate_id, rt_id, submitted_by
  into v_hh
  from public.households
  where id = p_household_id;

  if v_hh.id is null or v_hh.estate_id <> private.estate_id() then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  v_is_head := (
    (v_hh.id = private.my_household_id() and private.is_household_head())
    or v_hh.submitted_by = v_user_id
  );
  v_is_rt := private.is_rt_head_of_fresh(v_hh.rt_id) and private.aal2();

  if not (v_is_head or v_is_rt) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  return private.upsert_household_kk(p_household_id, p_kk);
end;
$$;
revoke execute on function public.set_household_kk_number(uuid, text) from public, anon;
grant execute on function public.set_household_kk_number(uuid, text) to authenticated;

create or replace function public.reveal_resident_identity(
  p_resident_id uuid,
  p_reason_code text,
  p_reason_text text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_estate_id uuid := private.estate_id();
  v_res record;
  v_reason text := nullif(trim(coalesce(p_reason_text, '')), '');
  v_safe_code text := case
    when p_reason_code in ('cover_letter', 'data_verification', 'kelurahan_request', 'other') then p_reason_code
    else 'other'
  end;
  v_count_hour integer;
  v_keys record;
  v_cipher bytea;
  v_plain text;
begin
  if v_actor is null or v_estate_id is null then
    return jsonb_build_object('ok', false, 'error', 'identity.forbidden');
  end if;

  select r.id, r.estate_id, r.household_id, r.rt_id
  into v_res
  from public.residents r
  where r.id = p_resident_id;

  if v_res.id is null or v_res.estate_id <> v_estate_id then
    return jsonb_build_object('ok', false, 'error', 'common.not_found');
  end if;

  if p_reason_code not in ('cover_letter', 'data_verification', 'kelurahan_request', 'other')
     or (p_reason_code = 'other' and char_length(coalesce(v_reason, '')) < 10) then
    insert into public.sensitive_access_logs (
      estate_id, actor_id, resident_id, household_id, field, reason_code, reason_text, success, failure_reason
    ) values (
      v_res.estate_id, v_actor, p_resident_id, v_res.household_id, 'nik', v_safe_code, v_reason, false, 'identity.reason_required'
    );
    return jsonb_build_object('ok', false, 'error', 'identity.reason_required');
  end if;

  if not private.aal2() then
    insert into public.sensitive_access_logs (
      estate_id, actor_id, resident_id, household_id, field, reason_code, reason_text, success, failure_reason
    ) values (
      v_res.estate_id, v_actor, p_resident_id, v_res.household_id, 'nik', v_safe_code, v_reason, false, 'auth.mfa_required'
    );
    return jsonb_build_object('ok', false, 'error', 'auth.mfa_required');
  end if;

  if not private.is_rt_head_of_fresh(v_res.rt_id) then
    insert into public.sensitive_access_logs (
      estate_id, actor_id, resident_id, household_id, field, reason_code, reason_text, success, failure_reason
    ) values (
      v_res.estate_id, v_actor, p_resident_id, v_res.household_id, 'nik', v_safe_code, v_reason, false, 'identity.forbidden'
    );
    return jsonb_build_object('ok', false, 'error', 'identity.forbidden');
  end if;

  select count(*)::integer into v_count_hour
  from public.sensitive_access_logs
  where actor_id = v_actor
    and success = true
    and created_at > now() - interval '1 hour';

  if v_count_hour >= 30 then
    insert into public.sensitive_access_logs (
      estate_id, actor_id, resident_id, household_id, field, reason_code, reason_text, success, failure_reason
    ) values (
      v_res.estate_id, v_actor, p_resident_id, v_res.household_id, 'nik', v_safe_code, v_reason, false, 'identity.rate_limited'
    );
    return jsonb_build_object('ok', false, 'error', 'identity.rate_limited');
  end if;

  select ri.nik_enc into v_cipher
  from private.resident_identities ri
  where ri.resident_id = p_resident_id;

  if v_cipher is null then
    insert into public.sensitive_access_logs (
      estate_id, actor_id, resident_id, household_id, field, reason_code, reason_text, success, failure_reason
    ) values (
      v_res.estate_id, v_actor, p_resident_id, v_res.household_id, 'nik', v_safe_code, v_reason, false, 'common.not_found'
    );
    return jsonb_build_object('ok', false, 'error', 'common.not_found');
  end if;

  begin
    select enc_key into v_keys from private.get_identity_keys();
    v_plain := extensions.pgp_sym_decrypt(v_cipher, v_keys.enc_key);
  exception when others then
    insert into public.sensitive_access_logs (
      estate_id, actor_id, resident_id, household_id, field, reason_code, reason_text, success, failure_reason
    ) values (
      v_res.estate_id, v_actor, p_resident_id, v_res.household_id, 'nik', v_safe_code, v_reason, false, sqlerrm
    );
    return jsonb_build_object('ok', false, 'error', case when sqlerrm = 'identity.maintenance' then 'identity.maintenance' else 'errors.unknown' end);
  end;

  insert into public.sensitive_access_logs (
    estate_id, actor_id, resident_id, household_id, field, reason_code, reason_text, success
  ) values (
    v_res.estate_id, v_actor, p_resident_id, v_res.household_id, 'nik', v_safe_code, v_reason, true
  );

  return jsonb_build_object('ok', true, 'value', v_plain);
end;
$$;
revoke execute on function public.reveal_resident_identity(uuid, text, text) from public, anon;
grant execute on function public.reveal_resident_identity(uuid, text, text) to authenticated;

create or replace function public.reveal_household_kk_number(
  p_household_id uuid,
  p_reason_code text,
  p_reason_text text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_estate_id uuid := private.estate_id();
  v_hh record;
  v_reason text := nullif(trim(coalesce(p_reason_text, '')), '');
  v_safe_code text := case
    when p_reason_code in ('cover_letter', 'data_verification', 'kelurahan_request', 'other') then p_reason_code
    else 'other'
  end;
  v_count_hour integer;
  v_keys record;
  v_cipher bytea;
  v_plain text;
begin
  if v_actor is null or v_estate_id is null then
    return jsonb_build_object('ok', false, 'error', 'identity.forbidden');
  end if;

  select id, estate_id, rt_id into v_hh
  from public.households
  where id = p_household_id;

  if v_hh.id is null or v_hh.estate_id <> v_estate_id then
    return jsonb_build_object('ok', false, 'error', 'common.not_found');
  end if;

  if p_reason_code not in ('cover_letter', 'data_verification', 'kelurahan_request', 'other')
     or (p_reason_code = 'other' and char_length(coalesce(v_reason, '')) < 10) then
    insert into public.sensitive_access_logs (
      estate_id, actor_id, household_id, field, reason_code, reason_text, success, failure_reason
    ) values (
      v_hh.estate_id, v_actor, p_household_id, 'kk_number', v_safe_code, v_reason, false, 'identity.reason_required'
    );
    return jsonb_build_object('ok', false, 'error', 'identity.reason_required');
  end if;

  if not private.aal2() then
    insert into public.sensitive_access_logs (
      estate_id, actor_id, household_id, field, reason_code, reason_text, success, failure_reason
    ) values (
      v_hh.estate_id, v_actor, p_household_id, 'kk_number', v_safe_code, v_reason, false, 'auth.mfa_required'
    );
    return jsonb_build_object('ok', false, 'error', 'auth.mfa_required');
  end if;

  if not private.is_rt_head_of_fresh(v_hh.rt_id) then
    insert into public.sensitive_access_logs (
      estate_id, actor_id, household_id, field, reason_code, reason_text, success, failure_reason
    ) values (
      v_hh.estate_id, v_actor, p_household_id, 'kk_number', v_safe_code, v_reason, false, 'identity.forbidden'
    );
    return jsonb_build_object('ok', false, 'error', 'identity.forbidden');
  end if;

  select count(*)::integer into v_count_hour
  from public.sensitive_access_logs
  where actor_id = v_actor
    and success = true
    and created_at > now() - interval '1 hour';

  if v_count_hour >= 30 then
    insert into public.sensitive_access_logs (
      estate_id, actor_id, household_id, field, reason_code, reason_text, success, failure_reason
    ) values (
      v_hh.estate_id, v_actor, p_household_id, 'kk_number', v_safe_code, v_reason, false, 'identity.rate_limited'
    );
    return jsonb_build_object('ok', false, 'error', 'identity.rate_limited');
  end if;

  select hi.kk_enc into v_cipher
  from private.household_identities hi
  where hi.household_id = p_household_id;

  if v_cipher is null then
    insert into public.sensitive_access_logs (
      estate_id, actor_id, household_id, field, reason_code, reason_text, success, failure_reason
    ) values (
      v_hh.estate_id, v_actor, p_household_id, 'kk_number', v_safe_code, v_reason, false, 'common.not_found'
    );
    return jsonb_build_object('ok', false, 'error', 'common.not_found');
  end if;

  begin
    select enc_key into v_keys from private.get_identity_keys();
    v_plain := extensions.pgp_sym_decrypt(v_cipher, v_keys.enc_key);
  exception when others then
    insert into public.sensitive_access_logs (
      estate_id, actor_id, household_id, field, reason_code, reason_text, success, failure_reason
    ) values (
      v_hh.estate_id, v_actor, p_household_id, 'kk_number', v_safe_code, v_reason, false, sqlerrm
    );
    return jsonb_build_object('ok', false, 'error', case when sqlerrm = 'identity.maintenance' then 'identity.maintenance' else 'errors.unknown' end);
  end;

  insert into public.sensitive_access_logs (
    estate_id, actor_id, household_id, field, reason_code, reason_text, success
  ) values (
    v_hh.estate_id, v_actor, p_household_id, 'kk_number', v_safe_code, v_reason, true
  );

  return jsonb_build_object('ok', true, 'value', v_plain);
end;
$$;
revoke execute on function public.reveal_household_kk_number(uuid, text, text) from public, anon;
grant execute on function public.reveal_household_kk_number(uuid, text, text) to authenticated;

create or replace function private.reencrypt_identities(p_old_suffix text default '', p_new_suffix text default '')
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_enc text;
  v_new_enc text;
  v_new_hmac text;
  v_row record;
  v_plain text;
  v_count integer := 0;
begin
  select decrypted_secret into v_old_enc
  from vault.decrypted_secrets
  where name = 'identity_encryption_key' || coalesce(p_old_suffix, '')
  limit 1;

  select decrypted_secret into v_new_enc
  from vault.decrypted_secrets
  where name = 'identity_encryption_key' || coalesce(p_new_suffix, '')
  limit 1;

  select decrypted_secret into v_new_hmac
  from vault.decrypted_secrets
  where name = 'identity_hmac_key' || coalesce(p_new_suffix, '')
  limit 1;

  if v_old_enc is null or v_new_enc is null or v_new_hmac is null then
    raise exception 'identity.keys_missing' using errcode = 'P0001';
  end if;

  for v_row in select resident_id, nik_enc from private.resident_identities loop
    v_plain := extensions.pgp_sym_decrypt(v_row.nik_enc, v_old_enc);
    update private.resident_identities
    set nik_enc = extensions.pgp_sym_encrypt(v_plain, v_new_enc, 'cipher-algo=aes256'),
        nik_hash = encode(extensions.hmac(v_plain, v_new_hmac, 'sha256'), 'hex'),
        updated_at = now()
    where resident_id = v_row.resident_id;
    v_count := v_count + 1;
  end loop;

  for v_row in select household_id, kk_enc from private.household_identities loop
    v_plain := extensions.pgp_sym_decrypt(v_row.kk_enc, v_old_enc);
    update private.household_identities
    set kk_enc = extensions.pgp_sym_encrypt(v_plain, v_new_enc, 'cipher-algo=aes256'),
        kk_hash = encode(extensions.hmac(v_plain, v_new_hmac, 'sha256'), 'hex'),
        updated_at = now()
    where household_id = v_row.household_id;
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
