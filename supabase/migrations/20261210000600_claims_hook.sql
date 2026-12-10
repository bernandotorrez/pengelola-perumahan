-- Migration 000600: Custom Access Token Hook (docs/05-security.md §3.1)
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

grant usage on schema private to supabase_auth_admin;
revoke execute on function private.custom_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function private.custom_access_token_hook(jsonb) to supabase_auth_admin;
