-- Migration 20261224010100: move a block to another RT (docs D49).
-- The RT of a house is copied from its block (units, households, residents), so a block's RT may only change
-- through this function, which moves the current structure together and leaves history where it was.

-- A direct UPDATE of blocks.rt_id would leave houses, households and residents in the old RT.
revoke update on public.blocks from authenticated;
grant update (name, map_image_path, sort_order) on public.blocks to authenticated;

create or replace function public.move_block_to_rt(p_block_id uuid, p_rt_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_old_rt uuid;
  v_units integer;
begin
  if v_estate is null or not private.has_role_fresh('super_admin') then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  if p_block_id is null or p_rt_id is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select rt_id into v_old_rt from public.blocks where id = p_block_id and estate_id = v_estate for update;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.rts where id = p_rt_id and estate_id = v_estate) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  if p_rt_id = v_old_rt then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.rts where id = p_rt_id and not is_active) then
    raise exception 'rt.inactive' using errcode = 'P0001';
  end if;

  update public.blocks set rt_id = p_rt_id, updated_at = now() where id = p_block_id;

  update public.units set rt_id = p_rt_id where block_id = p_block_id;
  get diagnostics v_units = row_count;

  -- Current households and their residents follow; moved-out households and old bills, payments, reports and
  -- visit logs stay under the RT of their time. New rows pick the new RT from the house as usual.
  update public.households h set rt_id = p_rt_id
  from public.units u
  where u.id = h.unit_id and u.block_id = p_block_id and h.status <> 'moved_out';

  update public.residents r set rt_id = p_rt_id
  from public.households h
  join public.units u on u.id = h.unit_id
  where h.id = r.household_id and u.block_id = p_block_id and h.status <> 'moved_out';

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, old_data, new_data)
  values (v_estate, auth.uid(), 'rpc:move_block_to_rt', 'blocks', p_block_id,
          jsonb_build_object('rt_id', v_old_rt),
          jsonb_build_object('to_rt_id', p_rt_id, 'units', v_units));

  return v_units;
end;
$$;
revoke all on function public.move_block_to_rt(uuid, uuid) from public, anon;
grant execute on function public.move_block_to_rt(uuid, uuid) to authenticated;
