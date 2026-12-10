-- Migration 000700: RLS helper functions in private schema (docs/05-security.md §3.2)
-- All helpers are STABLE SECURITY DEFINER SET search_path = '' so they are never inlined
-- into caller queries and private schema stays closed to authenticated/anon.

create or replace function private.estate_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(auth.jwt() ->> 'estate_id', '')::uuid
$$;

create or replace function private.has_role(r text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'roles') ? r, false)
$$;

create or replace function private.has_any_role(rs text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'roles') ?| rs, false)
$$;

create or replace function private.is_board()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_any_role(array[
    'super_admin','ketua_rw','ketua_rt','bendahara','sekretaris','koordinator_security'
  ])
$$;

create or replace function private.rt_scopes()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    array(select jsonb_array_elements_text(coalesce(auth.jwt() -> 'rt_scopes', '[]'::jsonb)))::uuid[],
    '{}'::uuid[]
  )
$$;

create or replace function private.my_occupied_unit_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    array(select jsonb_array_elements_text(coalesce(auth.jwt() -> 'occupied_unit_ids', '[]'::jsonb)))::uuid[],
    '{}'::uuid[]
  )
$$;

create or replace function private.my_owned_unit_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    array(select jsonb_array_elements_text(coalesce(auth.jwt() -> 'owned_unit_ids', '[]'::jsonb)))::uuid[],
    '{}'::uuid[]
  )
$$;

create or replace function private.my_unit_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select private.my_occupied_unit_ids() || private.my_owned_unit_ids()
$$;

create or replace function private.my_move_in()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(auth.jwt() ->> 'household_move_in', '')::date
$$;

create or replace function private.my_household_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(auth.jwt() ->> 'household_id', '')::uuid
$$;

create or replace function private.is_household_head()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((auth.jwt() ->> 'is_household_head')::boolean, false)
$$;

create or replace function private.aal2()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

create or replace function private.is_rt_head_of_fresh(p_rt uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = auth.uid()
      and ur.role = 'ketua_rt'
      and ur.rt_id = p_rt
      and ur.estate_id = p.estate_id
      and ur.revoked_at is null
  )
$$;

create or replace function private.has_role_fresh(r public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = auth.uid()
      and ur.role = r
      and ur.estate_id = p.estate_id
      and ur.revoked_at is null
  )
$$;
