-- Per-estate RBAC customisation (D43), part 2: the engine that keeps user_roles in step with custom-role assignments,
-- and the two small changes grant_role/revoke_role need so a direct grant and a custom role never fight.

-- Authorisation without the estate lock, for read-only RPCs. Same rule as private.lock_role_admin().
create function private.assert_role_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
begin
  if v_estate_id is null or not private.aal2() or not private.has_role_fresh('super_admin') then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  return v_estate_id;
end;
$$;

-- The (base role, RT scope, source custom role) triples a user should hold through custom roles.
-- A ketua_rt entry without an RT cannot be materialised (the table forbids it) and is skipped.
create function private.estate_role_wanted(p_estate_id uuid, p_user_id uuid)
returns table (base_role public.app_role, rt_scope uuid, source_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select b.base_role,
         case when b.base_role = 'ketua_rt' then a.rt_id end,
         a.estate_role_id
  from public.estate_role_assignments a
  join public.estate_roles r on r.id = a.estate_role_id and r.estate_id = a.estate_id
  cross join lateral unnest(r.base_roles) as b(base_role)
  where a.estate_id = p_estate_id
    and a.user_id = p_user_id
    and (b.base_role <> 'ketua_rt' or a.rt_id is not null)
$$;

-- Reconcile one user's custom-role rows with their assignments. Returns true when a role was added or revoked
-- (the caller then notifies the user).
--   * A row without a tag is a direct grant: never touched, never duplicated by a custom role.
--   * A tagged row whose source stopped yielding it but another assignment still does is re-tagged, not revoked.
--   * Callers hold the estate lock (private.lock_role_admin), so this never races another role change.
create function private.sync_estate_role_user(p_estate_id uuid, p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_revoked integer;
  v_added integer;
begin
  -- Accounts that were anonymised or left the estate keep nothing through custom roles.
  if not exists (
    select 1 from public.profiles where id = p_user_id and estate_id = p_estate_id and anonymized_at is null
  ) then
    delete from public.estate_role_assignments where estate_id = p_estate_id and user_id = p_user_id;
  end if;

  update public.user_roles ur
  set source_estate_role_id = w.source_id
  from (
    select distinct on (x.base_role, x.rt_scope) x.base_role, x.rt_scope, x.source_id
    from private.estate_role_wanted(p_estate_id, p_user_id) x
    order by x.base_role, x.rt_scope, x.source_id
  ) w
  where ur.estate_id = p_estate_id and ur.user_id = p_user_id and ur.revoked_at is null
    and ur.source_estate_role_id is not null
    and ur.role = w.base_role and ur.rt_id is not distinct from w.rt_scope
    and ur.source_estate_role_id <> w.source_id
    and not exists (
      select 1 from private.estate_role_wanted(p_estate_id, p_user_id) y
      where y.base_role = ur.role and y.rt_scope is not distinct from ur.rt_id and y.source_id = ur.source_estate_role_id
    );

  update public.user_roles ur
  set revoked_at = now(), revoked_by = auth.uid()
  where ur.estate_id = p_estate_id and ur.user_id = p_user_id and ur.revoked_at is null
    and ur.source_estate_role_id is not null
    and not exists (
      select 1 from private.estate_role_wanted(p_estate_id, p_user_id) y
      where y.base_role = ur.role and y.rt_scope is not distinct from ur.rt_id
    );
  get diagnostics v_revoked = row_count;

  insert into public.user_roles (estate_id, user_id, role, rt_id, granted_by, source_estate_role_id)
  select p_estate_id, p_user_id, w.base_role, w.rt_scope, auth.uid(), w.source_id
  from (
    select distinct on (x.base_role, x.rt_scope) x.base_role, x.rt_scope, x.source_id
    from private.estate_role_wanted(p_estate_id, p_user_id) x
    order by x.base_role, x.rt_scope, x.source_id
  ) w
  where not exists (
    select 1 from public.user_roles ur
    where ur.estate_id = p_estate_id and ur.user_id = p_user_id and ur.revoked_at is null
      and ur.role = w.base_role and ur.rt_id is not distinct from w.rt_scope
  )
  on conflict do nothing;
  get diagnostics v_added = row_count;

  return v_revoked + v_added > 0;
end;
$$;

-- grant_role: a direct grant over a row that a custom role materialised adopts it (drops the tag), so revoking the
-- custom role later cannot take away something the admin granted by hand.
create or replace function public.grant_role(p_user_id uuid, p_role public.app_role, p_rt_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.lock_role_admin();
begin
  perform private.check_role_scope(v_estate_id, p_role, p_rt_id);
  if not exists (
    select 1 from public.profiles where id = p_user_id and estate_id = v_estate_id and anonymized_at is null
  ) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  insert into public.user_roles (estate_id, user_id, role, rt_id, granted_by)
  values (v_estate_id, p_user_id, p_role, p_rt_id, auth.uid())
  on conflict do nothing;
  if found then
    perform private.notify_role_change(v_estate_id, p_user_id);
  else
    update public.user_roles set source_estate_role_id = null, granted_by = auth.uid()
    where estate_id = v_estate_id and user_id = p_user_id and role = p_role
      and rt_id is not distinct from p_rt_id and revoked_at is null and source_estate_role_id is not null;
  end if;
end;
$$;

-- revoke_role: a row that a custom role materialised can only be removed by changing the custom role
-- (rbac.managed_by_estate_role); otherwise the assignment and the row would disagree. After a direct row is revoked,
-- a custom role that still yields the same role re-materialises it.
create or replace function public.revoke_role(p_user_id uuid, p_role public.app_role, p_rt_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.lock_role_admin();
  v_assignment_id uuid;
  v_source uuid;
begin
  perform private.check_role_scope(v_estate_id, p_role, p_rt_id);
  select id, source_estate_role_id into v_assignment_id, v_source
    from public.user_roles
    where estate_id = v_estate_id and user_id = p_user_id and role = p_role
      and rt_id is not distinct from p_rt_id and revoked_at is null;
  if not found then
    return;
  end if;
  if v_source is not null then
    raise exception 'rbac.managed_by_estate_role' using errcode = 'P0001';
  end if;
  if p_role = 'super_admin' and not exists (
    select 1
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id and p.estate_id = ur.estate_id
    where ur.estate_id = v_estate_id and ur.role = 'super_admin'
      and ur.revoked_at is null and ur.user_id <> p_user_id and p.anonymized_at is null
  ) then
    raise exception 'roles.last_super_admin' using errcode = 'P0001';
  end if;

  update public.user_roles set revoked_at = now(), revoked_by = auth.uid()
    where id = v_assignment_id and estate_id = v_estate_id;
  perform private.sync_estate_role_user(v_estate_id, p_user_id);
  perform private.notify_role_change(v_estate_id, p_user_id);
end;
$$;

revoke all on function private.assert_role_admin(), private.estate_role_wanted(uuid, uuid),
  private.sync_estate_role_user(uuid, uuid) from public, anon, authenticated;
