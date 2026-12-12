create table public.visitor_passes (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  host_id uuid not null references auth.users(id),
  visitor_name text not null check (char_length(visitor_name) between 2 and 80),
  visitor_phone text,
  vehicle_plate text,
  visitor_type public.visitor_type not null default 'guest',
  purpose text,
  valid_from timestamptz not null,
  valid_until timestamptz not null,
  is_multi_entry boolean not null default false,
  token_hash text not null unique,
  status public.visitor_pass_status not null default 'active',
  used_count integer not null default 0,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  check (valid_until > valid_from and valid_until - valid_from <= interval '7 days')
);

create index visitor_passes_unit_idx on public.visitor_passes (unit_id, created_at desc);
create index visitor_passes_host_idx on public.visitor_passes (host_id);
create index visitor_passes_active_idx on public.visitor_passes (estate_id, valid_until)
  where status = 'active';

alter table public.visitor_passes enable row level security;
revoke all on public.visitor_passes from anon, authenticated;
grant select on public.visitor_passes to authenticated;
create policy visitor_passes_read on public.visitor_passes for select to authenticated
using (
  estate_id = (select private.estate_id())
  and (
    host_id = (select auth.uid())
    or unit_id = any((select private.my_occupied_unit_ids())::uuid[])
    or (select private.has_any_role(array['security', 'koordinator_security', 'super_admin']))
  )
);

create function private.can_host_visitor_at(p_estate_id uuid, p_unit_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.residents r
    join public.households h on h.id = r.household_id and h.estate_id = r.estate_id
    where r.user_id = auth.uid()
      and r.estate_id = p_estate_id
      and h.unit_id = p_unit_id
      and r.is_active
      and h.status = 'verified'
  )
$$;
revoke all on function private.can_host_visitor_at(uuid, uuid) from public, anon, authenticated;

create function public.create_visitor_pass(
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

  v_token := rtrim(translate(encode(extensions.gen_random_bytes(16), 'base64'), '+/', '-_'), '=');

  insert into public.visitor_passes (
    estate_id, unit_id, host_id, visitor_name, visitor_phone, vehicle_plate,
    visitor_type, purpose, valid_from, valid_until, is_multi_entry, token_hash
  ) values (
    v_estate, p_unit_id, v_host, v_name, nullif(trim(p_phone), ''), nullif(trim(p_plate), ''),
    p_type, nullif(trim(p_purpose), ''), p_valid_from, p_valid_until,
    coalesce(p_multi_entry, false), encode(extensions.digest(v_token, 'sha256'), 'hex')
  )
  returning id into v_pass_id;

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
revoke all on function public.create_visitor_pass(uuid, text, public.visitor_type, timestamptz, timestamptz, text, text, text, boolean, uuid)
from public, anon, authenticated;
grant execute on function public.create_visitor_pass(uuid, text, public.visitor_type, timestamptz, timestamptz, text, text, text, boolean, uuid)
to authenticated;

create function public.cancel_visitor_pass(p_pass_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pass public.visitor_passes%rowtype;
begin
  select * into v_pass from public.visitor_passes
  where estate_id = private.estate_id() and id = p_pass_id
  for update;

  if not found or auth.uid() is null
    or (v_pass.host_id <> auth.uid() and not private.can_host_visitor_at(v_pass.estate_id, v_pass.unit_id)) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if v_pass.status = 'active' and v_pass.valid_until > now() then
    update public.visitor_passes set status = 'cancelled', cancelled_at = now()
    where estate_id = v_pass.estate_id and id = v_pass.id;
  end if;
end;
$$;
revoke all on function public.cancel_visitor_pass(uuid) from public, anon, authenticated;
grant execute on function public.cancel_visitor_pass(uuid) to authenticated;

create function public.get_visitor_pass_public(p_token text, p_ip inet default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hits integer;
  v_card record;
begin
  insert into private.rate_limits (key, window_start, count)
  values ('visitor_pass_public:' || coalesce(host(p_ip), 'anon'), date_trunc('minute', now()), 1)
  on conflict (key, window_start) do update set count = private.rate_limits.count + 1
  returning count into v_hits;

  if v_hits > 60 then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{22}$' then
    return jsonb_build_object('status', 'not_found');
  end if;

  select p.visitor_name, p.valid_from, p.valid_until, p.status,
    b.code as block_code, e.name as estate_name
  into v_card
  from public.visitor_passes p
  join public.units u on u.estate_id = p.estate_id and u.id = p.unit_id
  join public.blocks b on b.estate_id = u.estate_id and b.id = u.block_id
  join public.estates e on e.id = p.estate_id
  where p.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');

  if not found then
    return jsonb_build_object('status', 'not_found');
  elsif v_card.status <> 'active' then
    return jsonb_build_object('status', v_card.status);
  elsif v_card.valid_until <= now() then
    return jsonb_build_object('status', 'expired');
  end if;

  return jsonb_build_object(
    'status', v_card.status, 'visitor_name', v_card.visitor_name, 'estate_name', v_card.estate_name,
    'block_code', v_card.block_code, 'valid_from', v_card.valid_from, 'valid_until', v_card.valid_until
  );
end;
$$;
revoke all on function public.get_visitor_pass_public(text, inet) from public, anon, authenticated;
grant execute on function public.get_visitor_pass_public(text, inet) to service_role;
