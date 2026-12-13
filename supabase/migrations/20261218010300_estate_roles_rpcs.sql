-- Per-estate RBAC customisation (D43), part 3: custom-role RPCs. All of them are security definer, need a fresh
-- super_admin of the caller's own estate with aal2 (common.forbidden / 42501 otherwise), never read or write another
-- estate, and audit every change in audit_logs.

create function private.normalize_estate_role_input(
  p_name text, p_description text, p_base_roles public.app_role[],
  out o_name text, out o_description text, out o_base_roles public.app_role[]
)
language plpgsql
immutable
set search_path = ''
as $$
begin
  o_name := btrim(coalesce(p_name, ''));
  if char_length(o_name) not between 2 and 60 then
    raise exception 'rbac.invalid_name' using errcode = '22023';
  end if;
  o_description := nullif(btrim(coalesce(p_description, '')), '');
  if o_description is not null and char_length(o_description) > 300 then
    raise exception 'rbac.invalid_description' using errcode = '22023';
  end if;
  if p_base_roles is null or cardinality(p_base_roles) = 0 or array_position(p_base_roles, null) is not null then
    raise exception 'rbac.invalid_base_roles' using errcode = '22023';
  end if;
  if 'super_admin' = any (p_base_roles) then
    raise exception 'rbac.super_admin_not_allowed' using errcode = '22023';
  end if;
  o_base_roles := array(select distinct r from unnest(p_base_roles) as r order by r);
end;
$$;

create function public.create_estate_role(p_name text, p_description text, p_base_roles public.app_role[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.lock_role_admin();
  v_name text;
  v_description text;
  v_bundle public.app_role[];
  v_id uuid;
begin
  select o_name, o_description, o_base_roles into v_name, v_description, v_bundle
    from private.normalize_estate_role_input(p_name, p_description, p_base_roles);
  if (select count(*) from public.estate_roles where estate_id = v_estate_id) >= 30 then
    raise exception 'rbac.too_many_roles' using errcode = 'P0001';
  end if;

  begin
    insert into public.estate_roles (estate_id, name, description, base_roles, created_by)
    values (v_estate_id, v_name, v_description, v_bundle, auth.uid())
    returning id into v_id;
  exception when unique_violation then
    raise exception 'rbac.name_taken' using errcode = '23505';
  end;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (v_estate_id, auth.uid(), 'rpc:create_estate_role', 'estate_roles', v_id,
    jsonb_build_object('name', v_name, 'description', v_description, 'base_roles', v_bundle));
  return v_id;
end;
$$;

create function public.update_estate_role(
  p_id uuid, p_name text, p_description text, p_base_roles public.app_role[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.lock_role_admin();
  v_old public.estate_roles%rowtype;
  v_name text;
  v_description text;
  v_bundle public.app_role[];
  v_user uuid;
  v_holders integer := 0;
  v_affected integer := 0;
begin
  select * into v_old from public.estate_roles where id = p_id and estate_id = v_estate_id for update;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  select o_name, o_description, o_base_roles into v_name, v_description, v_bundle
    from private.normalize_estate_role_input(p_name, p_description, p_base_roles);

  -- Holders live in the table even when their account was anonymised afterwards; the sync below clears those.
  if 'ketua_rt' = any (v_bundle) and not 'ketua_rt' = any (v_old.base_roles) and exists (
    select 1
    from public.estate_role_assignments a
    join public.profiles p on p.id = a.user_id and p.estate_id = a.estate_id and p.anonymized_at is null
    where a.estate_role_id = p_id and a.rt_id is null
  ) then
    raise exception 'rbac.rt_required_for_holders' using errcode = 'P0001';
  end if;

  begin
    update public.estate_roles
    set name = v_name, description = v_description, base_roles = v_bundle
    where id = p_id and estate_id = v_estate_id;
  exception when unique_violation then
    raise exception 'rbac.name_taken' using errcode = '23505';
  end;

  if v_bundle is distinct from v_old.base_roles then
    -- An RT scope only means something while the bundle contains ketua_rt.
    if not 'ketua_rt' = any (v_bundle) then
      update public.estate_role_assignments set rt_id = null where estate_role_id = p_id and rt_id is not null;
    end if;
    for v_user in
      select user_id from public.estate_role_assignments where estate_role_id = p_id and estate_id = v_estate_id
      order by user_id
    loop
      v_holders := v_holders + 1;
      if private.sync_estate_role_user(v_estate_id, v_user) then
        v_affected := v_affected + 1;
        perform private.notify_role_change(v_estate_id, v_user);
      end if;
    end loop;
  end if;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, old_data, new_data)
  values (v_estate_id, auth.uid(), 'rpc:update_estate_role', 'estate_roles', p_id,
    jsonb_build_object('name', v_old.name, 'description', v_old.description, 'base_roles', v_old.base_roles),
    jsonb_build_object('name', v_name, 'description', v_description, 'base_roles', v_bundle,
      'holders', v_holders, 'holders_changed', v_affected));
end;
$$;

create function public.delete_estate_role(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.lock_role_admin();
  v_old public.estate_roles%rowtype;
  v_users uuid[];
  v_user uuid;
  v_affected integer := 0;
begin
  select * into v_old from public.estate_roles where id = p_id and estate_id = v_estate_id for update;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(user_id order by user_id), '{}') into v_users
    from public.estate_role_assignments where estate_role_id = p_id and estate_id = v_estate_id;
  delete from public.estate_role_assignments where estate_role_id = p_id and estate_id = v_estate_id;
  foreach v_user in array v_users loop
    if private.sync_estate_role_user(v_estate_id, v_user) then
      v_affected := v_affected + 1;
      perform private.notify_role_change(v_estate_id, v_user);
    end if;
  end loop;

  -- Revoked rows keep their history but must not point at a role that no longer exists.
  update public.user_roles set source_estate_role_id = null
    where source_estate_role_id = p_id and estate_id = v_estate_id;
  delete from public.estate_roles where id = p_id and estate_id = v_estate_id;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, old_data, new_data)
  values (v_estate_id, auth.uid(), 'rpc:delete_estate_role', 'estate_roles', p_id,
    jsonb_build_object('name', v_old.name, 'description', v_old.description, 'base_roles', v_old.base_roles),
    jsonb_build_object('holders', cardinality(v_users), 'holders_changed', v_affected));
end;
$$;

-- p_rt_id is required when the bundle contains ketua_rt (it scopes only that row) and refused otherwise.
-- Assigning again is a no-op; assigning with a different RT moves the ketua_rt scope.
create function public.assign_estate_role(p_user_id uuid, p_estate_role_id uuid, p_rt_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.lock_role_admin();
  v_role public.estate_roles%rowtype;
  v_existing public.estate_role_assignments%rowtype;
  v_assignment_id uuid;
  v_changed boolean := false;
begin
  select * into v_role from public.estate_roles where id = p_estate_role_id and estate_id = v_estate_id;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.profiles where id = p_user_id and estate_id = v_estate_id and anonymized_at is null
  ) then
    raise exception 'rbac.user_not_found' using errcode = 'P0001';
  end if;

  if 'ketua_rt' = any (v_role.base_roles) then
    if p_rt_id is null then
      raise exception 'rbac.rt_required' using errcode = '22023';
    end if;
    if not exists (select 1 from public.rts where id = p_rt_id and estate_id = v_estate_id) then
      raise exception 'rbac.invalid_rt' using errcode = '22023';
    end if;
  elsif p_rt_id is not null then
    raise exception 'rbac.rt_not_allowed' using errcode = '22023';
  end if;

  select * into v_existing from public.estate_role_assignments
    where estate_role_id = p_estate_role_id and user_id = p_user_id;
  if not found then
    insert into public.estate_role_assignments (estate_id, estate_role_id, user_id, rt_id, assigned_by)
    values (v_estate_id, p_estate_role_id, p_user_id, p_rt_id, auth.uid())
    returning id into v_assignment_id;
    v_changed := true;
  elsif v_existing.rt_id is distinct from p_rt_id then
    update public.estate_role_assignments set rt_id = p_rt_id, assigned_by = auth.uid(), assigned_at = now()
      where id = v_existing.id;
    v_assignment_id := v_existing.id;
    v_changed := true;
  end if;

  if private.sync_estate_role_user(v_estate_id, p_user_id) then
    perform private.notify_role_change(v_estate_id, p_user_id);
  end if;

  if v_changed then
    insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
    values (v_estate_id, auth.uid(), 'rpc:assign_estate_role', 'estate_role_assignments', v_assignment_id,
      jsonb_build_object('user_id', p_user_id, 'estate_role_id', p_estate_role_id, 'rt_id', p_rt_id,
        'base_roles', v_role.base_roles));
  end if;
end;
$$;

create function public.revoke_estate_role(p_user_id uuid, p_estate_role_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.lock_role_admin();
  v_assignment public.estate_role_assignments%rowtype;
  v_base_roles public.app_role[];
begin
  select base_roles into v_base_roles from public.estate_roles
    where id = p_estate_role_id and estate_id = v_estate_id;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  delete from public.estate_role_assignments
    where estate_role_id = p_estate_role_id and user_id = p_user_id and estate_id = v_estate_id
    returning * into v_assignment;
  if not found then
    return;
  end if;

  if private.sync_estate_role_user(v_estate_id, p_user_id) then
    perform private.notify_role_change(v_estate_id, p_user_id);
  end if;
  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, old_data)
  values (v_estate_id, auth.uid(), 'rpc:revoke_estate_role', 'estate_role_assignments', v_assignment.id,
    jsonb_build_object('user_id', p_user_id, 'estate_role_id', p_estate_role_id, 'rt_id', v_assignment.rt_id,
      'base_roles', v_base_roles));
end;
$$;

-- One row per custom role with its holders. holders: [{user_id, full_name, rt_id, rt_number}] ordered by name;
-- rt_id/rt_number are set only for a bundle that contains ketua_rt. No email, phone or identity data is returned.
create function public.list_estate_roles()
returns table (
  id uuid,
  name text,
  description text,
  base_roles public.app_role[],
  holder_count integer,
  holders jsonb,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_estate_id uuid := private.assert_role_admin();
begin
  return query
  select r.id, r.name, r.description, r.base_roles,
         coalesce(h.holder_count, 0)::integer,
         coalesce(h.holders, '[]'::jsonb),
         r.created_at, r.updated_at
  from public.estate_roles r
  left join lateral (
    select count(*) as holder_count,
           jsonb_agg(jsonb_build_object(
             'user_id', a.user_id, 'full_name', p.full_name, 'rt_id', a.rt_id, 'rt_number', t.number
           ) order by p.full_name, a.user_id) as holders
    from public.estate_role_assignments a
    join public.profiles p on p.id = a.user_id and p.estate_id = a.estate_id and p.anonymized_at is null
    left join public.rts t on t.id = a.rt_id
    where a.estate_role_id = r.id and a.estate_id = r.estate_id
  ) h on true
  where r.estate_id = v_estate_id
  order by lower(r.name), r.id;
end;
$$;

revoke all on function private.normalize_estate_role_input(text, text, public.app_role[])
  from public, anon, authenticated;
revoke all on function public.create_estate_role(text, text, public.app_role[]),
  public.update_estate_role(uuid, text, text, public.app_role[]),
  public.delete_estate_role(uuid),
  public.assign_estate_role(uuid, uuid, uuid),
  public.revoke_estate_role(uuid, uuid),
  public.list_estate_roles()
  from public, anon, authenticated;
grant execute on function public.create_estate_role(text, text, public.app_role[]),
  public.update_estate_role(uuid, text, text, public.app_role[]),
  public.delete_estate_role(uuid),
  public.assign_estate_role(uuid, uuid, uuid),
  public.revoke_estate_role(uuid, uuid),
  public.list_estate_roles()
  to authenticated;
