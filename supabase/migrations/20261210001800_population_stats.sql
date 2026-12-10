-- Migration 001800: Aggregate population statistics RPC (docs/07 §2.1, T1.09)

create or replace function public.get_population_stats(
  p_rt_id uuid default null,
  p_block_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_is_board boolean := private.is_board();
  v_global_board boolean := private.has_any_role(array['super_admin','ketua_rw','sekretaris','bendahara','koordinator_security']);
  v_rt_scopes uuid[] := private.rt_scopes();
  v_total_units integer;
  v_total_residents integer;
  v_units_occ jsonb;
  v_hh_status jsonb;
  v_gender jsonb;
  v_res_status jsonb;
  v_age_groups jsonb;
  v_by_rt jsonb;
begin
  if auth.uid() is null or v_estate_id is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not v_is_board and (p_rt_id is not null or p_block_id is not null) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if v_is_board and not v_global_board and p_rt_id is not null and not (p_rt_id = any(v_rt_scopes)) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  with scoped_units as (
    select u.id, u.rt_id, u.occupancy_status
    from public.units u
    where u.estate_id = v_estate_id
      and (not v_is_board or v_global_board or u.rt_id = any(v_rt_scopes))
      and (p_rt_id is null or u.rt_id = p_rt_id)
      and (p_block_id is null or u.block_id = p_block_id)
  )
  select
    count(*)::int,
    jsonb_build_object(
      'owner_occupied', count(*) filter (where occupancy_status = 'owner_occupied'),
      'rented', count(*) filter (where occupancy_status = 'rented'),
      'vacant', count(*) filter (where occupancy_status = 'vacant'),
      'renovation', count(*) filter (where occupancy_status = 'renovation'),
      'not_handed_over', count(*) filter (where occupancy_status = 'not_handed_over')
    )
  into v_total_units, v_units_occ
  from scoped_units;

  with scoped_units as (
    select u.id
    from public.units u
    where u.estate_id = v_estate_id
      and (not v_is_board or v_global_board or u.rt_id = any(v_rt_scopes))
      and (p_rt_id is null or u.rt_id = p_rt_id)
      and (p_block_id is null or u.block_id = p_block_id)
  ),
  scoped_hh as (
    select h.status
    from public.households h
    join scoped_units su on su.id = h.unit_id
  )
  select jsonb_build_object(
    'verified', count(*) filter (where status = 'verified'),
    'pending_verification', count(*) filter (where status = 'pending_verification'),
    'rejected', count(*) filter (where status = 'rejected'),
    'moved_out', count(*) filter (where status = 'moved_out')
  )
  into v_hh_status
  from scoped_hh;

  with scoped_units as (
    select u.id
    from public.units u
    where u.estate_id = v_estate_id
      and (not v_is_board or v_global_board or u.rt_id = any(v_rt_scopes))
      and (p_rt_id is null or u.rt_id = p_rt_id)
      and (p_block_id is null or u.block_id = p_block_id)
  ),
  active_res as (
    select
      r.gender,
      r.residency_status,
      case
        when r.birth_date is null then 'unknown'
        when extract(year from age(current_date, r.birth_date)) < 6 then '0-5'
        when extract(year from age(current_date, r.birth_date)) < 18 then '6-17'
        when extract(year from age(current_date, r.birth_date)) < 60 then '18-59'
        else '60+'
      end as age_group
    from public.residents r
    join public.households h on h.id = r.household_id
    join scoped_units su on su.id = r.unit_id
    where r.is_active = true
      and h.status = 'verified'
  )
  select
    count(*)::int,
    jsonb_build_object(
      'male', count(*) filter (where gender = 'male'),
      'female', count(*) filter (where gender = 'female'),
      'unknown', count(*) filter (where gender is null)
    ),
    jsonb_build_object(
      'permanent', count(*) filter (where residency_status = 'permanent'),
      'contract', count(*) filter (where residency_status = 'contract'),
      'staying_with', count(*) filter (where residency_status = 'staying_with'),
      'temporary', count(*) filter (where residency_status = 'temporary')
    ),
    jsonb_build_object(
      '0-5', count(*) filter (where age_group = '0-5'),
      '6-17', count(*) filter (where age_group = '6-17'),
      '18-59', count(*) filter (where age_group = '18-59'),
      '60+', count(*) filter (where age_group = '60+'),
      'unknown', count(*) filter (where age_group = 'unknown')
    )
  into v_total_residents, v_gender, v_res_status, v_age_groups
  from active_res;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'rt_number', rt.number,
        'rt_name', coalesce(rt.name, 'RT ' || lpad(rt.number::text, 2, '0')),
        'units_count', (
          select count(*)::int from public.units u
          where u.rt_id = rt.id
            and (p_block_id is null or u.block_id = p_block_id)
        ),
        'active_residents_count', (
          select count(*)::int
          from public.residents r
          join public.households h on h.id = r.household_id
          where r.rt_id = rt.id
            and r.is_active = true
            and h.status = 'verified'
            and (p_block_id is null or r.unit_id in (select id from public.units where block_id = p_block_id))
        )
      )
      order by rt.number
    ),
    '[]'::jsonb
  )
  into v_by_rt
  from public.rts rt
  where rt.estate_id = v_estate_id
    and (not v_is_board or v_global_board or rt.id = any(v_rt_scopes))
    and (p_rt_id is null or rt.id = p_rt_id);

  return jsonb_build_object(
    'total_units', coalesce(v_total_units, 0),
    'total_active_residents', coalesce(v_total_residents, 0),
    'units_by_occupancy', coalesce(v_units_occ, '{}'::jsonb),
    'households_by_status', coalesce(v_hh_status, '{}'::jsonb),
    'by_gender', coalesce(v_gender, '{}'::jsonb),
    'by_residency_status', coalesce(v_res_status, '{}'::jsonb),
    'by_age_group', coalesce(v_age_groups, '{}'::jsonb),
    'by_rt', v_by_rt
  );
end;
$$;
revoke execute on function public.get_population_stats(uuid, uuid) from public, anon;
grant execute on function public.get_population_stats(uuid, uuid) to authenticated;
