-- Per-estate RBAC customisation (D43), part 4: narrow-only page access.
-- A deny hides a page from a system role in this estate's UI. It cannot grant anything, cannot touch super_admin or the
-- roles page, and is NOT data protection: RLS and RPC checks decide what any role can actually read or write.

create function public.set_page_access(p_role public.app_role, p_path text, p_allowed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.lock_role_admin();
  v_id uuid;
begin
  if p_role is null or p_path is null or p_allowed is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  if p_role = 'super_admin' then
    raise exception 'rbac.protected_role' using errcode = '22023';
  end if;
  if p_path !~ '^/admin(/[a-z0-9-]+)*$' or char_length(p_path) > 120 then
    raise exception 'rbac.invalid_path' using errcode = '22023';
  end if;
  if p_path in ('/admin', '/admin/pengaturan/peran') then
    raise exception 'rbac.protected_path' using errcode = '22023';
  end if;

  if p_allowed then
    delete from public.estate_page_denies
      where estate_id = v_estate_id and role = p_role and path = p_path
      returning id into v_id;
    if v_id is not null then
      insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
      values (v_estate_id, auth.uid(), 'rpc:set_page_access', 'estate_page_denies', v_id,
        jsonb_build_object('role', p_role, 'path', p_path, 'allowed', true));
    end if;
    return;
  end if;

  if (select count(*) from public.estate_page_denies where estate_id = v_estate_id) >= 400 then
    raise exception 'rbac.too_many_denies' using errcode = 'P0001';
  end if;
  insert into public.estate_page_denies (estate_id, role, path, created_by)
  values (v_estate_id, p_role, p_path, auth.uid())
  on conflict (estate_id, role, path) do nothing
  returning id into v_id;
  if v_id is not null then
    insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
    values (v_estate_id, auth.uid(), 'rpc:set_page_access', 'estate_page_denies', v_id,
      jsonb_build_object('role', p_role, 'path', p_path, 'allowed', false));
  end if;
end;
$$;

-- Removes every deny of the estate, or only those of one role. Returns how many were removed.
create function public.reset_page_access(p_role public.app_role default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.lock_role_admin();
  v_removed integer;
begin
  delete from public.estate_page_denies
    where estate_id = v_estate_id and (p_role is null or role = p_role);
  get diagnostics v_removed = row_count;
  if v_removed > 0 then
    insert into public.audit_logs (estate_id, actor_id, action, table_name, new_data)
    values (v_estate_id, auth.uid(), 'rpc:reset_page_access', 'estate_page_denies',
      jsonb_build_object('role', p_role, 'removed', v_removed));
  end if;
  return v_removed;
end;
$$;

-- The caller's estate denies, for building the menu. Any board role may read them; nothing else is returned.
create function public.get_page_access_overrides()
returns table (role public.app_role, path text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_estate_id uuid := private.estate_id();
begin
  if v_estate_id is null or not private.is_board() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  return query
  select d.role, d.path from public.estate_page_denies d
  where d.estate_id = v_estate_id
  order by d.path, d.role;
end;
$$;

revoke all on function public.set_page_access(public.app_role, text, boolean),
  public.reset_page_access(public.app_role), public.get_page_access_overrides()
  from public, anon, authenticated;
grant execute on function public.set_page_access(public.app_role, text, boolean),
  public.reset_page_access(public.app_role), public.get_page_access_overrides()
  to authenticated;
