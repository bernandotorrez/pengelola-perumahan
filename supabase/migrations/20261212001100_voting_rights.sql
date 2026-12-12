create or replace function public.update_household(p_household_id uuid, p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_household public.households%rowtype;
  v_delegate_id uuid;
  v_birth date;
  v_delegating boolean := coalesce(p_patch ? 'voting_delegate_resident_id', false);
begin
  if (not v_delegating or p_patch ?| array['occupancy', 'move_in_date'])
    and not private.can_manage_household(p_household_id)
  then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select * into v_household from public.households
  where estate_id = v_estate_id and id = p_household_id
  for update;
  if not found then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if v_delegating then
    if v_household.status <> 'verified' or not exists (
      select 1 from public.residents r
      where r.estate_id = v_estate_id and r.household_id = p_household_id
        and r.id = v_household.head_resident_id and r.is_active and r.user_id = auth.uid()
    ) then
      raise exception 'common.forbidden' using errcode = '42501';
    end if;

    v_delegate_id := nullif(p_patch ->> 'voting_delegate_resident_id', '')::uuid;
    if v_delegate_id = v_household.head_resident_id then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;

    if v_delegate_id is not null then
      select r.birth_date into v_birth from public.residents r
      where r.estate_id = v_estate_id and r.household_id = p_household_id
        and r.id = v_delegate_id and r.is_active;

      if not found then
        raise exception 'common.not_found' using errcode = 'P0001';
      end if;
      if v_birth is null or not isfinite(v_birth)
        or v_birth > ((now() at time zone 'Asia/Jakarta')::date - interval '17 years')::date
      then
        raise exception 'household.delegate_not_adult' using errcode = 'P0001';
      end if;
    end if;

    update public.households set voting_delegate_resident_id = v_delegate_id
    where estate_id = v_estate_id and id = p_household_id;
  end if;

  if p_patch ? 'occupancy' then
    update public.households set occupancy = (p_patch ->> 'occupancy')::public.household_occupancy
    where estate_id = v_estate_id and id = p_household_id;
  end if;

  if p_patch ? 'move_in_date' then
    update public.households set move_in_date = nullif(p_patch ->> 'move_in_date', '')::date
    where estate_id = v_estate_id and id = p_household_id;
  end if;
end;
$$;

alter policy estate_settings_update on public.estate_settings
  using (
    estate_id = (select private.estate_id())
    and (select private.has_role_fresh('super_admin'))
    and (select private.aal2())
    and exists (
      select 1 from public.profiles p where p.id = (select auth.uid())
        and p.estate_id = estate_settings.estate_id and p.anonymized_at is null
    )
  );
