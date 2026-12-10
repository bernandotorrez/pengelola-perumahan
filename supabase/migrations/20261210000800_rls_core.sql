-- Migration 000800: RLS policies & explicit grants for core tables + get_display_names RPC
-- Reference: docs/05-security.md §4, docs/07-api-backend.md §9

-- 1. estates
grant select, update on public.estates to authenticated;
create policy estates_select on public.estates for select to authenticated
  using (id = (select private.estate_id()));
create policy estates_update on public.estates for update to authenticated
  using (
    id = (select private.estate_id())
    and (select private.has_role('super_admin'))
    and (select private.aal2())
  )
  with check (id = (select private.estate_id()));

-- 2. estate_settings
grant select, update on public.estate_settings to authenticated;
create policy estate_settings_select on public.estate_settings for select to authenticated
  using (estate_id = (select private.estate_id()));
create policy estate_settings_update on public.estate_settings for update to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.has_role('super_admin'))
    and (select private.aal2())
  )
  with check (estate_id = (select private.estate_id()));

-- 3. rts
grant select, insert, update on public.rts to authenticated;
create policy rts_select on public.rts for select to authenticated
  using (estate_id = (select private.estate_id()));
create policy rts_insert on public.rts for insert to authenticated
  with check (
    estate_id = (select private.estate_id())
    and (select private.has_role('super_admin'))
    and (select private.aal2())
  );
create policy rts_update on public.rts for update to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.has_role('super_admin'))
    and (select private.aal2())
  )
  with check (estate_id = (select private.estate_id()));

-- 4. blocks
grant select, insert, update on public.blocks to authenticated;
create policy blocks_select on public.blocks for select to authenticated
  using (estate_id = (select private.estate_id()));
create policy blocks_insert on public.blocks for insert to authenticated
  with check (
    estate_id = (select private.estate_id())
    and (select private.has_role('super_admin'))
    and (select private.aal2())
  );
create policy blocks_update on public.blocks for update to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.has_role('super_admin'))
    and (select private.aal2())
  )
  with check (estate_id = (select private.estate_id()));

-- 5. units
grant select, insert, update on public.units to authenticated;
create policy units_select on public.units for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (
      (select private.is_board())
      or (select private.has_role('security'))
      or id = any((select private.my_unit_ids())::uuid[])
    )
  );
create policy units_insert on public.units for insert to authenticated
  with check (
    estate_id = (select private.estate_id())
    and (select private.has_role('super_admin'))
    and (select private.aal2())
  );
create policy units_update on public.units for update to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.has_role('super_admin'))
    and (select private.aal2())
  )
  with check (estate_id = (select private.estate_id()));

-- 6. unit_owners
grant select, insert, update on public.unit_owners to authenticated;
create policy unit_owners_select on public.unit_owners for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (
      (select private.is_board())
      or user_id = (select auth.uid())
    )
  );
create policy unit_owners_insert on public.unit_owners for insert to authenticated
  with check (
    estate_id = (select private.estate_id())
    and (select private.aal2())
    and (
      (select private.has_role('super_admin'))
      or exists (
        select 1 from public.units u
        where u.id = unit_id
          and u.estate_id = (select private.estate_id())
          and u.rt_id = any((select private.rt_scopes())::uuid[])
      )
    )
  );
create policy unit_owners_update on public.unit_owners for update to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.aal2())
    and (
      (select private.has_role('super_admin'))
      or exists (
        select 1 from public.units u
        where u.id = unit_id
          and u.estate_id = (select private.estate_id())
          and u.rt_id = any((select private.rt_scopes())::uuid[])
      )
    )
  )
  with check (estate_id = (select private.estate_id()));

-- 7. profiles (SELECT here; non-claim UPDATE granted in T0.11 migration 000900)
grant select on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or (
      estate_id = (select private.estate_id())
      and ((select private.is_board()) or (select private.has_role('security')))
    )
  );

-- 8. user_roles (SELECT only; mutations via grant_role/revoke_role RPC)
grant select on public.user_roles to authenticated;
create policy user_roles_select on public.user_roles for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (
      user_id = (select auth.uid())
      or (select private.is_board())
    )
  );

-- 9. households (SELECT only; mutations via RPC)
grant select on public.households to authenticated;
create policy households_select on public.households for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (
      id = (select private.my_household_id())
      or submitted_by = (select auth.uid())
      or (select private.has_any_role(array['super_admin','ketua_rw','sekretaris']))
      or rt_id = any((select private.rt_scopes())::uuid[])
    )
  );

-- 10. residents (SELECT only; bendahara & security do NOT read residents)
grant select on public.residents to authenticated;
create policy residents_select on public.residents for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (
      household_id = (select private.my_household_id())
      or exists (
        select 1 from public.households h
        where h.id = household_id and h.submitted_by = (select auth.uid())
      )
      or (select private.has_any_role(array['super_admin','ketua_rw','sekretaris']))
      or rt_id = any((select private.rt_scopes())::uuid[])
    )
  );

-- 11. household_invites
grant select on public.household_invites to authenticated;
create policy household_invites_select on public.household_invites for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and household_id = (select private.my_household_id())
    and (select private.is_household_head())
  );

-- 12. invite_attempts: zero privileges for anon/authenticated (service_role only)

-- 13. audit_logs
grant select on public.audit_logs to authenticated;
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.has_any_role(array['super_admin','ketua_rw']))
  );

-- 14. job_runs
grant select on public.job_runs to authenticated;
create policy job_runs_select on public.job_runs for select to authenticated
  using ((select private.has_role('super_admin')));

-- 15. app_config
grant select on public.app_config to authenticated;
create policy app_config_select on public.app_config for select to authenticated
  using (true);

-- 16. Directory helper RPC: get_display_names (docs/07-api-backend.md §9)
create or replace function public.get_display_names(p_user_ids uuid[])
returns table (
  user_id uuid,
  full_name text,
  avatar_path text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid;
begin
  if auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  v_estate_id := private.estate_id();
  if v_estate_id is null then
    return;
  end if;

  if coalesce(array_length(p_user_ids, 1), 0) > 200 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  return query
  select p.id as user_id, p.full_name, p.avatar_path
  from public.profiles p
  where p.estate_id = v_estate_id
    and p.id = any(p_user_ids);
end;
$$;

revoke execute on function public.get_display_names(uuid[]) from public, anon;
grant execute on function public.get_display_names(uuid[]) to authenticated;
