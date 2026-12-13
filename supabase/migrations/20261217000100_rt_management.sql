-- Rename and deactivate RTs (estate structure). Numbers stay fixed because roles, invite codes and labels
-- are built from them; deactivation hides an RT from new structure work while keeping all history.

alter table public.rts
  add column is_active boolean not null default true,
  add column deactivated_at timestamptz;

-- Estate admins change RTs only through the RPCs below, so a direct UPDATE cannot touch number/estate/state.
revoke update on public.rts from authenticated;
grant update (name) on public.rts to authenticated;

create or replace function public.update_rt(p_rt_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
begin
  if v_estate is null or not private.has_role_fresh('super_admin') then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  if v_name is not null and char_length(v_name) > 60 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  update public.rts set name = v_name, updated_at = now()
  where id = p_rt_id and estate_id = v_estate;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (v_estate, auth.uid(), 'rpc:update_rt', 'rts', p_rt_id, jsonb_build_object('name', v_name));
end;
$$;

create or replace function public.set_rt_active(p_rt_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
begin
  if v_estate is null or not private.has_role_fresh('super_admin') then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  if p_active is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.rts where id = p_rt_id and estate_id = v_estate) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not p_active then
    -- Residents and the RT head must be moved first, otherwise they would be orphaned.
    if exists (
      select 1 from public.households
      where rt_id = p_rt_id and estate_id = v_estate and status <> 'moved_out'
    ) then
      raise exception 'rt.has_households' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.user_roles
      where rt_id = p_rt_id and estate_id = v_estate and role = 'ketua_rt' and revoked_at is null
    ) then
      raise exception 'rt.has_head' using errcode = 'P0001';
    end if;
  end if;

  update public.rts
  set is_active = p_active,
      deactivated_at = case when p_active then null else now() end,
      updated_at = now()
  where id = p_rt_id;
  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (v_estate, auth.uid(), 'rpc:set_rt_active', 'rts', p_rt_id, jsonb_build_object('is_active', p_active));
end;
$$;

revoke all on function public.update_rt(uuid, text), public.set_rt_active(uuid, boolean) from public, anon;
grant execute on function public.update_rt(uuid, text), public.set_rt_active(uuid, boolean) to authenticated;

-- New blocks and units cannot be created under an inactive RT (CSV import included).
create or replace function private.reject_inactive_rt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.rts where id = new.rt_id and not is_active) then
    raise exception 'rt.inactive' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger blocks_reject_inactive_rt before insert on public.blocks
  for each row execute function private.reject_inactive_rt();
create trigger units_reject_inactive_rt before insert on public.units
  for each row execute function private.reject_inactive_rt();
