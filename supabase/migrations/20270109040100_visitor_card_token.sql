-- Derive the original 128-bit credential from a random pass ID and a server-only key.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'visitor_card_key_v1') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'visitor_card_key_v1');
  end if;
end;
$$;

create function private.visitor_card_token(p_estate uuid, p_host uuid, p_pass uuid)
returns text language plpgsql stable security definer set search_path = ''
as $$
declare
  v_key text;
  v_mac bytea;
begin
  select decrypted_secret into strict v_key from vault.decrypted_secrets where name = 'visitor_card_key_v1';
  v_mac := extensions.hmac(concat_ws(':', p_estate, p_host, p_pass), v_key, 'sha256');
  return rtrim(translate(encode(substr(v_mac, 1, 16), 'base64'), '+/', '-_'), '=');
end;
$$;
revoke all on function private.visitor_card_token(uuid, uuid, uuid) from public, anon, authenticated;

create or replace function public.create_visitor_pass(
  p_unit_id uuid,
  p_visitor_name text,
  p_type public.visitor_type,
  p_valid_from timestamptz,
  p_valid_until timestamptz,
  p_phone text default null,
  p_plate text default null,
  p_purpose text default null,
  p_multi_entry boolean default false,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_host uuid := auth.uid();
  v_estate uuid := private.estate_id();
  v_name text := trim(p_visitor_name);
  v_scope text;
  v_request_key uuid;
  v_previous jsonb;
  v_token text;
  v_pass_id uuid;
begin
  if v_host is null
    or not exists (select 1 from public.units where estate_id = v_estate and id = p_unit_id)
    or not private.can_host_visitor_at(v_estate, p_unit_id) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if p_client_request_id is not null then
    v_scope := concat_ws(':', 'create_visitor_pass', v_estate, v_host, p_unit_id, p_client_request_id);
    v_request_key := left(encode(extensions.digest(v_scope, 'sha256'), 'hex'), 32)::uuid;
    perform pg_advisory_xact_lock(hashtextextended(v_request_key::text, 0));

    select result into v_previous
    from private.idempotency_keys
    where key = v_request_key and user_id = v_host and rpc = 'create_visitor_pass'
      and created_at > now() - interval '24 hours';

    if v_previous is not null then
      v_pass_id := (v_previous ->> 'pass_id')::uuid;
      v_token := extensions.pgp_sym_decrypt(decode(v_previous ->> 'encrypted_token', 'hex'), v_scope);
      return jsonb_build_object('pass_id', v_pass_id, 'token', v_token, 'url', '/g/' || v_token);
    end if;
  end if;

  if v_name is null or char_length(v_name) not between 2 and 80 or p_type is null then
    raise exception 'visitors.invalid_details' using errcode = 'P0001';
  end if;

  if p_valid_from is null or p_valid_until is null
    or not isfinite(p_valid_from) or not isfinite(p_valid_until)
    or p_valid_until <= greatest(p_valid_from, now())
    or p_valid_until - p_valid_from > interval '7 days' then
    raise exception 'visitors.invalid_window' using errcode = 'P0001';
  end if;

  v_pass_id := gen_random_uuid();
  v_token := private.visitor_card_token(v_estate, v_host, v_pass_id);

  insert into public.visitor_passes (
    id, estate_id, unit_id, host_id, visitor_name, visitor_phone, vehicle_plate,
    visitor_type, purpose, valid_from, valid_until, is_multi_entry, token_hash
  ) values (
    v_pass_id, v_estate, p_unit_id, v_host, v_name, nullif(trim(p_phone), ''), nullif(trim(p_plate), ''),
    p_type, nullif(trim(p_purpose), ''), p_valid_from, p_valid_until,
    coalesce(p_multi_entry, false), encode(extensions.digest(v_token, 'sha256'), 'hex')
  );

  if v_request_key is not null then
    -- The request ID is absent from storage. A retry must supply it to decrypt the response token.
    insert into private.idempotency_keys (key, user_id, rpc, result)
    values (
      v_request_key, v_host, 'create_visitor_pass',
      jsonb_build_object('pass_id', v_pass_id, 'encrypted_token',
        encode(extensions.pgp_sym_encrypt(v_token, v_scope), 'hex'))
    )
    on conflict (key) do update set result = excluded.result, created_at = now()
    where private.idempotency_keys.user_id = excluded.user_id and private.idempotency_keys.rpc = excluded.rpc;
  end if;

  return jsonb_build_object('pass_id', v_pass_id, 'token', v_token, 'url', '/g/' || v_token);
end;
$$;
-- Reading a legacy pass never invalidates an existing invitation. Only its host can opt in.
create function public.get_my_visitor_code(p_pass_id uuid, p_replace_legacy boolean default false)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_pass public.visitor_passes;
  v_token text;
  v_hash text;
begin
  select * into v_pass from public.visitor_passes
  where id = p_pass_id and estate_id = private.estate_id() and host_id = auth.uid()
    and status = 'active' and valid_until > now()
  for update;
  if not found or not private.can_host_visitor_at(v_pass.estate_id, v_pass.unit_id) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  v_token := private.visitor_card_token(v_pass.estate_id, v_pass.host_id, v_pass.id);
  v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');
  if v_pass.token_hash <> v_hash then
    if p_replace_legacy is not true then return null; end if;
    update public.visitor_passes set token_hash = v_hash
    where estate_id = v_pass.estate_id and id = v_pass.id;
  end if;
  return v_token;
end;
$$;
revoke all on function public.get_my_visitor_code(uuid, boolean) from public, anon;
grant execute on function public.get_my_visitor_code(uuid, boolean) to authenticated;
