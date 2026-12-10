-- Migration 001100: Estate structure bulk CSV import & directory unit search RPCs (docs/07 §2.1 & §9, T1.01)

create or replace function public.bulk_import_units(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_row jsonb;
  v_rt_num smallint;
  v_rt_id uuid;
  v_block_code text;
  v_block_id uuid;
  v_unit_num text;
  v_occ public.occupancy_status;
  v_party public.billing_party;
  v_billable boolean;
  v_rt_count integer := 0;
  v_block_count integer := 0;
  v_unit_count integer := 0;
begin
  if v_estate_id is null or not private.has_role_fresh('super_admin') then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_rt_num := (v_row ->> 'rt_number')::smallint;
    v_block_code := upper(trim(coalesce(v_row ->> 'block_code', '')));
    v_unit_num := upper(trim(coalesce(v_row ->> 'unit_number', '')));

    if v_rt_num is null or v_rt_num < 1 or v_rt_num > 99
       or v_block_code !~ '^[A-Z0-9]{1,6}$'
       or v_unit_num !~ '^[0-9]{1,4}[A-Z]?$' then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;

    v_occ := coalesce(nullif(v_row ->> 'occupancy_status', '')::public.occupancy_status, 'owner_occupied');
    v_party := coalesce(nullif(v_row ->> 'billing_party', '')::public.billing_party, 'owner');
    v_billable := coalesce((v_row ->> 'is_billable')::boolean, true);

    select id into v_rt_id
    from public.rts
    where estate_id = v_estate_id and number = v_rt_num;

    if v_rt_id is null then
      insert into public.rts (estate_id, number, name)
      values (v_estate_id, v_rt_num, 'RT ' || lpad(v_rt_num::text, 2, '0'))
      returning id into v_rt_id;
      v_rt_count := v_rt_count + 1;
    end if;

    select id into v_block_id
    from public.blocks
    where estate_id = v_estate_id and code = v_block_code;

    if v_block_id is null then
      insert into public.blocks (estate_id, rt_id, code, name)
      values (v_estate_id, v_rt_id, v_block_code, 'Blok ' || v_block_code)
      returning id into v_block_id;
      v_block_count := v_block_count + 1;
    end if;

    insert into public.units (
      estate_id, block_id, rt_id, number, label, occupancy_status, is_billable, billing_party
    ) values (
      v_estate_id, v_block_id, v_rt_id, v_unit_num, v_block_code || '-' || v_unit_num,
      v_occ, v_billable, v_party
    )
    on conflict (block_id, number) do update
      set occupancy_status = excluded.occupancy_status,
          is_billable = excluded.is_billable,
          billing_party = excluded.billing_party,
          updated_at = now();

    v_unit_count := v_unit_count + 1;
  end loop;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, new_data)
  values (
    v_estate_id,
    auth.uid(),
    'rpc:bulk_import_units',
    'units',
    jsonb_build_object(
      'rts_created', v_rt_count,
      'blocks_created', v_block_count,
      'units_upserted', v_unit_count
    )
  );

  return jsonb_build_object(
    'rts_created', v_rt_count,
    'blocks_created', v_block_count,
    'units_upserted', v_unit_count
  );
end;
$$;
revoke execute on function public.bulk_import_units(jsonb) from public, anon;
grant execute on function public.bulk_import_units(jsonb) to authenticated;

create or replace function public.search_units(p_query text default '', p_limit integer default 20)
returns table (
  unit_id uuid,
  label text,
  rt_number smallint,
  occupancy_status public.occupancy_status,
  head_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_is_board boolean := private.is_board();
  v_is_security boolean := private.has_role('security');
  v_global_board boolean := private.has_any_role(array['super_admin','ketua_rw','bendahara','sekretaris','koordinator_security']);
  v_q text := trim(coalesce(p_query, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
begin
  if v_estate_id is null or not (v_is_board or v_is_security) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  return query
  select
    u.id as unit_id,
    u.label,
    rt.number as rt_number,
    u.occupancy_status,
    case
      when r.full_name is null then null
      when not v_is_board and v_is_security then
        split_part(r.full_name, ' ', 1) ||
        case when position(' ' in r.full_name) > 0
             then ' ' || left(split_part(r.full_name, ' ', 2), 1) || '.'
             else '' end
      else r.full_name
    end as head_name
  from public.units u
  join public.rts rt on rt.id = u.rt_id
  left join public.households h
    on h.unit_id = u.id and h.status = 'verified'
  left join public.residents r
    on r.id = h.head_resident_id and r.is_active
  where u.estate_id = v_estate_id
    and (
      v_global_board
      or v_is_security
      or u.rt_id = any((select private.rt_scopes())::uuid[])
    )
    and (
      v_q = ''
      or u.label ilike '%' || v_q || '%'
      or (v_is_board and coalesce(r.full_name, '') ilike '%' || v_q || '%')
    )
  order by u.label asc
  limit v_limit;
end;
$$;
revoke execute on function public.search_units(text, integer) from public, anon;
grant execute on function public.search_units(text, integer) to authenticated;
