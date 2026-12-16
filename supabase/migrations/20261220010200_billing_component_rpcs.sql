-- Migration 20261220010200: RPCs for IPL components, rates and per-unit exemptions
-- (docs/superpowers/specs/2026-12-16-komponen-tarif-ipl-design.md §6)

create or replace function private.require_billing_admin()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  if not (private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;
  return v_estate_id;
end;
$$;
revoke execute on function private.require_billing_admin() from public, anon, authenticated;

create or replace function public.upsert_billing_component(
  p_id uuid,
  p_name text,
  p_is_active boolean default true,
  p_sort_order smallint default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.require_billing_admin();
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  -- A name is required to create; on update a null name keeps the stored one (activate/deactivate).
  if (p_id is null or p_name is not null)
     and (char_length(v_name) < 2 or char_length(v_name) > 60) then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  -- Serialise changes per estate so the 12-component limit and name check cannot race,
  -- without locking the estate row itself.
  perform pg_advisory_xact_lock(hashtextextended('billing_components:' || v_estate_id::text, 0));

  if p_id is null then
    if (select count(*) from public.billing_components where estate_id = v_estate_id) >= 12 then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.billing_components
      where estate_id = v_estate_id and lower(name) = lower(v_name)
    ) then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;

    insert into public.billing_components (estate_id, code, name, sort_order, is_active)
    values (
      v_estate_id,
      'k' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
      v_name,
      coalesce(p_sort_order, (select coalesce(max(sort_order), 0) + 1 from public.billing_components where estate_id = v_estate_id)),
      coalesce(p_is_active, true)
    )
    returning id into v_id;
    return v_id;
  end if;

  perform 1 from public.billing_components where id = p_id and estate_id = v_estate_id;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  if p_name is not null and exists (
    select 1 from public.billing_components
    where estate_id = v_estate_id and lower(name) = lower(v_name) and id <> p_id
  ) then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  update public.billing_components
  set name = case when p_name is null then name else v_name end,
      is_active = coalesce(p_is_active, is_active),
      sort_order = coalesce(p_sort_order, sort_order)
  where id = p_id;
  return p_id;
end;
$$;
revoke execute on function public.upsert_billing_component(uuid, text, boolean, smallint) from public, anon;
grant execute on function public.upsert_billing_component(uuid, text, boolean, smallint) to authenticated;

drop function public.set_billing_rate(bigint, date, text);

create or replace function public.set_billing_rates(
  p_effective_from date,
  p_items jsonb,
  p_note text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.require_billing_admin();
  v_cur_month date := date_trunc('month', (now() at time zone 'Asia/Jakarta')::date)::date;
  v_item jsonb;
  v_comp uuid;
  v_amount numeric;
  v_seen uuid[] := '{}'::uuid[];
  v_count integer := 0;
begin
  if p_effective_from is null
     or extract(day from p_effective_from) <> 1
     or p_effective_from < v_cur_month then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    begin
      v_comp := (v_item ->> 'component_id')::uuid;
      v_amount := (v_item ->> 'amount')::numeric;
    exception when others then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end;

    if v_comp is null or v_amount is null or v_amount <= 0 or v_amount <> trunc(v_amount)
       or v_amount > 1000000000000 or v_comp = any(v_seen) then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
    if not exists (
      select 1 from public.billing_components
      where id = v_comp and estate_id = v_estate_id and is_active
    ) then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
    v_seen := array_append(v_seen, v_comp);

    insert into public.billing_rates (estate_id, bill_type, component_id, amount, effective_from, note, created_by)
    values (v_estate_id, 'ipl', v_comp, v_amount::bigint, p_effective_from,
            nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
    on conflict (estate_id, component_id, effective_from) do update
      set amount = excluded.amount,
          note = excluded.note,
          created_by = auth.uid();
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
revoke execute on function public.set_billing_rates(date, jsonb, text) from public, anon;
grant execute on function public.set_billing_rates(date, jsonb, text) to authenticated;

create or replace function public.add_unit_component_exemption(
  p_unit_id uuid,
  p_component_ids uuid[],
  p_valid_from date,
  p_valid_until date,
  p_reason text
)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.require_billing_admin();
  v_cur_month date := date_trunc('month', (now() at time zone 'Asia/Jakarta')::date)::date;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_comp uuid;
  v_new uuid;
  v_ids uuid[] := '{}'::uuid[];
begin
  if p_valid_from is null
     or extract(day from p_valid_from) <> 1
     or p_valid_from < v_cur_month then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  if p_valid_until is not null
     and (extract(day from p_valid_until) <> 1 or p_valid_until < p_valid_from) then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  if char_length(v_reason) < 5 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  if p_component_ids is null
     or cardinality(p_component_ids) = 0
     or (select count(distinct c) from unnest(p_component_ids) c) <> cardinality(p_component_ids) then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  -- Lock the unit so two concurrent exemptions for it cannot both pass the overlap check.
  perform 1 from public.units where id = p_unit_id and estate_id = v_estate_id for update;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from unnest(p_component_ids) c
    where not exists (select 1 from public.billing_components bc where bc.id = c and bc.estate_id = v_estate_id)
  ) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  foreach v_comp in array p_component_ids loop
    if exists (
      select 1 from public.unit_component_exemptions e
      where e.unit_id = p_unit_id
        and e.component_id = v_comp
        and e.revoked_at is null
        and e.valid_from <= coalesce(p_valid_until, 'infinity'::date)
        and coalesce(e.valid_until, 'infinity'::date) >= p_valid_from
    ) then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;

    insert into public.unit_component_exemptions (estate_id, unit_id, component_id, valid_from, valid_until, reason)
    values (v_estate_id, p_unit_id, v_comp, p_valid_from, p_valid_until, v_reason)
    returning id into v_new;
    v_ids := array_append(v_ids, v_new);
  end loop;

  return v_ids;
end;
$$;
revoke execute on function public.add_unit_component_exemption(uuid, uuid[], date, date, text) from public, anon;
grant execute on function public.add_unit_component_exemption(uuid, uuid[], date, date, text) to authenticated;

create or replace function public.revoke_unit_component_exemption(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.require_billing_admin();
begin
  update public.unit_component_exemptions
  set revoked_at = now(), revoked_by = auth.uid()
  where id = p_id and estate_id = v_estate_id and revoked_at is null;
  if not found then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
end;
$$;
revoke execute on function public.revoke_unit_component_exemption(uuid) from public, anon;
grant execute on function public.revoke_unit_component_exemption(uuid) to authenticated;
