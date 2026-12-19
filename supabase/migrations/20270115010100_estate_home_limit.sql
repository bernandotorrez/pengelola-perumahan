-- Migration 20270115010100: the number of homes an estate may register follows the plan it pays for (D64).
-- Plans are 100, 200, 300, 400 and 500 homes; null means no limit (a custom deal above 500). Only a platform admin
-- sets the plan; an estate can read it and is refused when it tries to register one home too many.

alter table public.estates
  add column max_homes integer default 100 check (max_homes is null or max_homes > 0);

-- Smallest plan that holds n homes, or null above the largest plan (custom quote).
create function private.plan_tier_for_homes(p_homes integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_homes <= 100 then 100
    when p_homes <= 200 then 200
    when p_homes <= 300 then 300
    when p_homes <= 400 then 400
    when p_homes <= 500 then 500
  end
$$;
revoke all on function private.plan_tier_for_homes(integer) from public, anon, authenticated;

-- Existing estates get the plan that fits the homes they already have; none is locked out.
update public.estates e
set max_homes = private.plan_tier_for_homes((select count(*)::int from public.units u where u.estate_id = e.id));

-- Every way of adding a home (the structure form, the CSV import) ends in an insert on units, so the limit lives here.
-- A row that only re-states an existing home (the import updates by block and number) is not a new home.
create function private.enforce_home_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max integer;
  v_count integer;
begin
  -- Locks the estate row so two inserts cannot both take the last place.
  select e.max_homes into v_max from public.estates e where e.id = new.estate_id for no key update;
  if v_max is null then
    return new;
  end if;
  if exists (select 1 from public.units u where u.block_id = new.block_id and u.number = new.number) then
    return new;
  end if;
  select count(*)::int into v_count from public.units u where u.estate_id = new.estate_id;
  if v_count + 1 > v_max then
    raise exception 'plan.homes_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_home_limit() from public, anon, authenticated;
create trigger enforce_home_limit before insert on public.units
  for each row execute function private.enforce_home_limit();

-- What the board of an estate sees: its limit, the homes in use, and the plan that would fit one more home.
create function public.get_estate_plan()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_max integer;
  v_count integer;
begin
  if v_estate_id is null or not private.is_board() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  select e.max_homes into v_max from public.estates e where e.id = v_estate_id;
  select count(*)::int into v_count from public.units u where u.estate_id = v_estate_id;
  return jsonb_build_object(
    'max_homes', v_max,
    'units_count', v_count,
    'next_tier', private.plan_tier_for_homes(v_count + 1)
  );
end;
$$;
revoke execute on function public.get_estate_plan() from public, anon;
grant execute on function public.get_estate_plan() to authenticated;

-- Platform console: the list now carries each estate's limit.
drop function public.platform_list_estates();
create function public.platform_list_estates()
returns table (
  id uuid,
  slug text,
  name text,
  city text,
  timezone text,
  is_active boolean,
  created_at timestamptz,
  units_count bigint,
  active_households_count bigint,
  max_homes integer
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  perform private.platform_audit('rpc:platform_list_estates', null, null);

  return query
  select e.id, e.slug, e.name, e.city, e.timezone, e.is_active, e.created_at,
    (select count(*) from public.units u where u.estate_id = e.id),
    (select count(*) from public.households h where h.estate_id = e.id and h.status = 'verified'),
    e.max_homes
  from public.estates e
  order by e.created_at, e.slug;
end;
$$;
revoke all on function public.platform_list_estates() from public, anon;
grant execute on function public.platform_list_estates() to authenticated;

create function public.platform_set_estate_plan(p_estate_id uuid, p_max_homes integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate public.estates;
  v_count integer;
begin
  perform private.require_platform_admin();
  if p_estate_id is null or (p_max_homes is not null and p_max_homes < 1) then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_estate from public.estates e where e.id = p_estate_id for update;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  select count(*)::int into v_count from public.units u where u.estate_id = p_estate_id;
  if p_max_homes is not null and p_max_homes < v_count then
    raise exception 'platform.plan_below_units' using errcode = 'P0001';
  end if;

  update public.estates set max_homes = p_max_homes where id = p_estate_id;
  perform private.platform_audit('rpc:platform_set_estate_plan', p_estate_id,
    jsonb_build_object('max_homes', p_max_homes, 'previous', v_estate.max_homes, 'units_count', v_count));
  return jsonb_build_object('id', p_estate_id, 'max_homes', p_max_homes, 'units_count', v_count);
end;
$$;
revoke execute on function public.platform_set_estate_plan(uuid, integer) from public, anon;
grant execute on function public.platform_set_estate_plan(uuid, integer) to authenticated;
