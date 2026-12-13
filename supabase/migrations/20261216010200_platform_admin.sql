-- Migration 20261216010200: platform administrator role and console RPCs (T5.04, D41/D42).
--
-- A platform admin runs the multi-estate platform (create/activate/deactivate estates, appoint the first
-- Admin Sistem of an estate). It is NOT an estate role. It sees aggregate counts only and never any
-- resident, finance, identity, document or other domain row:
--   * platform admin accounts are estate-less (the claims hook never gives them an estate_id, so no RLS
--     policy can match any of their rows),
--   * platform_admins has no policy and no grant for API roles,
--   * every platform RPC requires a platform admin AND an aal2 session, and is written to audit_logs.
--
-- platform_admins is the one documented exception to "every domain row has estate_id" (docs/README rule 4).

create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);
alter table public.platform_admins enable row level security;
alter table public.platform_admins force row level security;
revoke all on table public.platform_admins from anon, authenticated;
-- No policy on purpose: with RLS enabled and no policy the API roles read and write nothing. Membership is
-- managed by scripts/bootstrap-platform-admin.ts (psql as the database owner) and checked through
-- public.is_platform_admin().

-- A platform admin must stay estate-less. The claims hook already guarantees it at token time; this guard
-- stops anybody from adding an account that also administers or lives in an estate.
create function private.platform_admins_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.profiles p where p.id = new.user_id and p.estate_id is not null)
    or exists (select 1 from public.user_roles ur where ur.user_id = new.user_id and ur.revoked_at is null)
  then
    raise exception 'platform.admin_has_estate' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger platform_admins_guard
  before insert on public.platform_admins
  for each row execute function private.platform_admins_guard();

-- Claims hook: same as migration 20261210000600 plus
--   * platform admins receive no estate claims (D41),
--   * users of an inactive estate receive no estate claims; 'estate_inactive' tells the UI why (D42).
create or replace function private.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_claims jsonb;
  v_estate_id uuid;
  v_estate_inactive boolean := false;
  v_claims_version integer := 0;
  v_roles text[] := '{}';
  v_rt_scopes text[] := '{}';
  v_household_id uuid := null;
  v_move_in date := null;
  v_is_head boolean := false;
  v_occupied_units text[] := '{}';
  v_owned_units text[] := '{}';
begin
  v_user_id := nullif(event ->> 'user_id', '')::uuid;
  v_claims := coalesce(event -> 'claims', '{}'::jsonb);

  if v_user_id is not null then
    select p.estate_id, coalesce(p.claims_version, 0)
    into v_estate_id, v_claims_version
    from public.profiles p
    where p.id = v_user_id;

    if v_estate_id is not null and exists (
      select 1 from public.platform_admins pa where pa.user_id = v_user_id
    ) then
      v_estate_id := null;
    end if;

    if v_estate_id is not null and not exists (
      select 1 from public.estates e where e.id = v_estate_id and e.is_active
    ) then
      v_estate_id := null;
      v_estate_inactive := true;
    end if;

    if v_estate_id is not null then
      select coalesce(array_agg(distinct ur.role::text), '{}')
      into v_roles
      from public.user_roles ur
      where ur.user_id = v_user_id
        and ur.estate_id = v_estate_id
        and ur.revoked_at is null;

      select coalesce(array_agg(distinct ur.rt_id::text), '{}')
      into v_rt_scopes
      from public.user_roles ur
      where ur.user_id = v_user_id
        and ur.estate_id = v_estate_id
        and ur.role = 'ketua_rt'
        and ur.revoked_at is null
        and ur.rt_id is not null;

      select
        r.household_id,
        coalesce(h.move_in_date, h.verified_at::date),
        (r.relationship = 'head' or h.head_resident_id = r.id)
      into v_household_id, v_move_in, v_is_head
      from public.residents r
      join public.households h on h.id = r.household_id
      where r.user_id = v_user_id
        and r.estate_id = v_estate_id
        and r.is_active = true
        and h.status = 'verified'
      order by h.verified_at desc nulls last, h.created_at desc
      limit 1;

      select coalesce(array_agg(distinct h.unit_id::text), '{}')
      into v_occupied_units
      from public.residents r
      join public.households h on h.id = r.household_id
      where r.user_id = v_user_id
        and r.estate_id = v_estate_id
        and r.is_active = true
        and h.status = 'verified';

      if coalesce(array_length(v_occupied_units, 1), 0) > 0 and not ('warga' = any(v_roles)) then
        v_roles := array_append(v_roles, 'warga');
      end if;

      select coalesce(array_agg(distinct uo.unit_id::text), '{}')
      into v_owned_units
      from public.unit_owners uo
      where uo.user_id = v_user_id
        and uo.estate_id = v_estate_id
        and uo.until is null;
    end if;
  end if;

  v_claims := v_claims || jsonb_build_object(
    'estate_id', v_estate_id,
    'estate_inactive', v_estate_inactive,
    'roles', to_jsonb(coalesce(v_roles, '{}')),
    'rt_scopes', to_jsonb(coalesce(v_rt_scopes, '{}')),
    'household_id', v_household_id,
    'household_move_in', v_move_in,
    'occupied_unit_ids', to_jsonb(coalesce(v_occupied_units, '{}')),
    'owned_unit_ids', to_jsonb(coalesce(v_owned_units, '{}')),
    'is_household_head', coalesce(v_is_head, false),
    'claims_version', coalesce(v_claims_version, 0)
  );

  return jsonb_set(event, '{claims}', v_claims);
end;
$$;

-- Helpers -------------------------------------------------------------------------------------------------
create function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (select 1 from public.platform_admins pa where pa.user_id = auth.uid())
$$;

revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

-- Every platform RPC starts here: platform admin (fresh table lookup, not a claim) and an aal2 session.
create function private.require_platform_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from public.platform_admins pa where pa.user_id = v_uid) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

create function private.platform_audit(p_action text, p_estate_id uuid, p_new_data jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (p_estate_id, auth.uid(), p_action, case when p_estate_id is null then null else 'estates' end,
    p_estate_id, p_new_data)
$$;

revoke all on function private.require_platform_admin(), private.platform_audit(text, uuid, jsonb)
  from public, anon, authenticated;

-- RPCs ------------------------------------------------------------------------------------------------------
-- Aggregate counts only: nothing here reads residents, finance or any other domain row.
create function public.platform_list_estates()
returns table (
  id uuid,
  slug text,
  name text,
  city text,
  timezone text,
  is_active boolean,
  created_at timestamptz,
  units_count bigint,
  active_households_count bigint
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  perform private.platform_audit('rpc:platform_list_estates', null, null);

  return query
  select e.id, e.slug, e.name, e.city, e.timezone, e.is_active, e.created_at,
    (select count(*) from public.units u where u.estate_id = e.id),
    (select count(*) from public.households h where h.estate_id = e.id and h.status = 'verified')
  from public.estates e
  order by e.created_at, e.slug;
end;
$$;

create function public.platform_create_estate(
  p_slug text,
  p_name text,
  p_city text default null,
  p_timezone text default 'Asia/Jakarta'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug text := trim(p_slug);
  v_name text := trim(p_name);
  v_city text := nullif(trim(p_city), '');
  v_base text;
  v_code text;
  v_n integer := 1;
  v_estate public.estates;
begin
  perform private.require_platform_admin();

  -- DNS label: 2-40 chars, lowercase letters/digits/hyphen, no leading/trailing hyphen, and no "--"
  -- (the "xx--" form is reserved for internationalised names).
  if v_slug is null or v_slug !~ '^[a-z0-9][a-z0-9-]{0,38}[a-z0-9]$' or v_slug like '%--%' then
    raise exception 'platform.invalid_slug' using errcode = '22023';
  end if;
  if v_slug = any (private.reserved_estate_slugs()) then
    raise exception 'platform.slug_reserved' using errcode = '22023';
  end if;
  if v_name is null or char_length(v_name) not between 2 and 120
    or (v_city is not null and char_length(v_city) > 80)
    or p_timezone is null
    or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_timezone)
  then
    raise exception 'platform.invalid_estate' using errcode = '22023';
  end if;
  if exists (select 1 from public.estates e where e.slug = v_slug) then
    raise exception 'platform.slug_taken' using errcode = '23505';
  end if;

  -- short_code prefixes receipt numbers: derive it from the slug and add a number on collision.
  v_base := left(upper(regexp_replace(v_slug, '[^a-z0-9]', '', 'g')), 8);
  v_code := v_base;
  while exists (select 1 from public.estates e where e.short_code = v_code) loop
    v_n := v_n + 1;
    if v_n > 99 then
      raise exception 'platform.invalid_estate' using errcode = '22023';
    end if;
    v_code := left(v_base, 8 - char_length(v_n::text)) || v_n::text;
  end loop;

  begin
    insert into public.estates (name, slug, short_code, city, timezone)
    values (v_name, v_slug, v_code, v_city, p_timezone)
    returning * into v_estate;
  exception when unique_violation then
    raise exception 'platform.slug_taken' using errcode = '23505';
  end;

  perform private.seed_estate_defaults(v_estate.id);
  perform private.platform_audit('rpc:platform_create_estate', v_estate.id,
    jsonb_build_object('slug', v_estate.slug, 'name', v_estate.name, 'city', v_estate.city,
      'timezone', v_estate.timezone));

  return jsonb_build_object('id', v_estate.id, 'slug', v_estate.slug, 'name', v_estate.name,
    'city', v_estate.city, 'timezone', v_estate.timezone, 'is_active', v_estate.is_active);
end;
$$;

create function public.platform_set_estate_active(p_estate_id uuid, p_active boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate public.estates;
begin
  perform private.require_platform_admin();
  if p_estate_id is null or p_active is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_estate from public.estates e where e.id = p_estate_id for update;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_estate.is_active is distinct from p_active then
    update public.estates set is_active = p_active where id = p_estate_id returning * into v_estate;
    -- Tell connected clients to refresh their claims; the JWT itself lapses within its expiry (<= 1 hour).
    update public.profiles set claims_version = claims_version + 1 where estate_id = p_estate_id;
  end if;

  perform private.platform_audit('rpc:platform_set_estate_active', p_estate_id,
    jsonb_build_object('is_active', v_estate.is_active));
  return jsonb_build_object('id', v_estate.id, 'is_active', v_estate.is_active,
    'deactivated_at', v_estate.deactivated_at);
end;
$$;

-- Appoints the FIRST Admin Sistem of an estate. Refuses when the estate already has one (later admins are
-- added by that admin through grant_role) and refuses platform admins and accounts of other estates.
create function public.platform_grant_first_admin(p_estate_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.require_platform_admin();
  v_profile public.profiles;
  v_existing uuid;
begin
  if p_estate_id is null or p_user_id is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  perform 1 from public.estates e where e.id = p_estate_id for update;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.platform_admins pa where pa.user_id = p_user_id) then
    raise exception 'platform.admin_cannot_be_estate_admin' using errcode = 'P0001';
  end if;

  select p.* into v_profile
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.id = p_user_id and p.anonymized_at is null and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= now());
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  if v_profile.estate_id is not null and v_profile.estate_id <> p_estate_id then
    raise exception 'platform.user_in_other_estate' using errcode = '23505';
  end if;

  select ur.user_id into v_existing
  from public.user_roles ur
  where ur.estate_id = p_estate_id and ur.role = 'super_admin' and ur.revoked_at is null
  order by ur.granted_at
  limit 1;
  if found then
    if v_existing = p_user_id then
      return jsonb_build_object('estate_id', p_estate_id, 'user_id', p_user_id, 'granted', false);
    end if;
    raise exception 'platform.estate_has_admin' using errcode = '23505';
  end if;

  update public.profiles set estate_id = p_estate_id where id = p_user_id;
  insert into public.user_roles (estate_id, user_id, role, granted_by)
  values (p_estate_id, p_user_id, 'super_admin', v_actor);

  perform private.platform_audit('rpc:platform_grant_first_admin', p_estate_id,
    jsonb_build_object('user_id', p_user_id));
  return jsonb_build_object('estate_id', p_estate_id, 'user_id', p_user_id, 'granted', true);
end;
$$;

revoke all on function public.platform_list_estates(),
  public.platform_create_estate(text, text, text, text),
  public.platform_set_estate_active(uuid, boolean),
  public.platform_grant_first_admin(uuid, uuid) from public, anon;
grant execute on function public.platform_list_estates(),
  public.platform_create_estate(text, text, text, text),
  public.platform_set_estate_active(uuid, boolean),
  public.platform_grant_first_admin(uuid, uuid) to authenticated;

-- Used only by the platform-invite-admin Edge Function (service role) to retry an invite for an account that
-- already exists, for example after the invite email went out but the grant failed. Returns the user id and
-- nothing else; platform_grant_first_admin decides whether that account may be appointed.
create function public.platform_find_user_by_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id from auth.users u
  where lower(u.email) = lower(trim(p_email)) and u.deleted_at is null
  limit 1
$$;

revoke all on function public.platform_find_user_by_email(text) from public, anon, authenticated;
grant execute on function public.platform_find_user_by_email(text) to service_role;
