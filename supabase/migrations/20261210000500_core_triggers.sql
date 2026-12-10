-- Migration 000500: Core triggers and private utility functions (docs/04-database-schema.md §20)
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.units_fill()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_rt_id uuid;
  v_code text;
begin
  select b.rt_id, b.code into v_rt_id, v_code
  from public.blocks b
  where b.id = new.block_id;

  if v_rt_id is null then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  new.rt_id := v_rt_id;
  new.label := v_code || '-' || new.number;
  return new;
end;
$$;

create or replace function private.fill_rt_from_unit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_rt_id uuid;
begin
  select u.rt_id into v_rt_id
  from public.units u
  where u.id = new.unit_id;

  if v_rt_id is null then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  new.rt_id := v_rt_id;
  return new;
end;
$$;

create or replace function private.residents_fill()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_unit_id uuid;
  v_rt_id uuid;
begin
  select h.unit_id, h.rt_id into v_unit_id, v_rt_id
  from public.households h
  where h.id = new.household_id;

  if v_unit_id is null then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  new.unit_id := v_unit_id;
  new.rt_id := v_rt_id;
  return new;
end;
$$;

create or replace function private.prevent_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'delete_not_allowed' using errcode = 'P0001';
end;
$$;

create or replace function private.sync_identity_active()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'residents' then
    update private.resident_identities
    set is_active = new.is_active, updated_at = now()
    where resident_id = new.id;
  elsif tg_table_name = 'households' then
    update private.household_identities
    set is_active = (new.status in ('pending_verification', 'verified')), updated_at = now()
    where household_id = new.id;
  end if;
  return new;
end;
$$;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  v_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
  if v_name is null or char_length(v_name) < 2 then
    v_name := split_part(coalesce(new.email, 'Warga Baru'), '@', 1);
  end if;
  if char_length(v_name) < 2 then
    v_name := 'Warga Baru';
  end if;
  v_name := left(v_name, 120);

  insert into public.profiles (id, full_name)
  values (new.id, v_name)
  on conflict (id) do nothing;

  return new;
end;
$$;

create or replace function private.bump_claims_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
  set claims_version = claims_version + 1,
      updated_at = now()
  where id = new.user_id;
  return new;
end;
$$;

create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid;
  v_record_id uuid;
  v_old jsonb;
  v_new jsonb;
  v_action text;
begin
  v_action := lower(tg_op);

  if tg_op = 'INSERT' then
    v_new := to_jsonb(new) - 'nik_enc' - 'nik_hash' - 'kk_enc' - 'kk_hash';
    v_estate_id := (v_new ->> 'estate_id')::uuid;
    v_record_id := coalesce((v_new ->> 'id')::uuid, (v_new ->> 'estate_id')::uuid);
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old) - 'nik_enc' - 'nik_hash' - 'kk_enc' - 'kk_hash';
    v_new := to_jsonb(new) - 'nik_enc' - 'nik_hash' - 'kk_enc' - 'kk_hash';
    v_estate_id := coalesce((v_new ->> 'estate_id')::uuid, (v_old ->> 'estate_id')::uuid);
    v_record_id := coalesce((v_new ->> 'id')::uuid, (v_new ->> 'estate_id')::uuid);
  elsif tg_op = 'DELETE' then
    v_old := to_jsonb(old) - 'nik_enc' - 'nik_hash' - 'kk_enc' - 'kk_hash';
    v_estate_id := (v_old ->> 'estate_id')::uuid;
    v_record_id := coalesce((v_old ->> 'id')::uuid, (v_old ->> 'estate_id')::uuid);
  end if;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, old_data, new_data)
  values (v_estate_id, auth.uid(), v_action, tg_table_name, v_record_id, v_old, v_new);

  return coalesce(new, old);
end;
$$;

-- updated_at triggers
create trigger set_updated_at before update on public.estates for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.estate_settings for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.rts for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.blocks for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.units for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.unit_owners for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.profiles for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.households for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.residents for each row execute function private.set_updated_at();

-- Auto-fill triggers
create trigger units_fill before insert or update of block_id, number on public.units
  for each row execute function private.units_fill();
create trigger households_fill before insert or update of unit_id on public.households
  for each row execute function private.fill_rt_from_unit();
create trigger residents_fill before insert or update of household_id on public.residents
  for each row execute function private.residents_fill();

-- Identity active sync
create trigger identity_active_sync after update of is_active on public.residents
  for each row execute function private.sync_identity_active();
create trigger identity_active_sync after update of status on public.households
  for each row execute function private.sync_identity_active();

-- Prevent delete
create trigger prevent_delete before delete on public.audit_logs
  for each row execute function private.prevent_delete();

-- Auth new user -> profiles
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Role changes -> bump claims_version
create trigger role_change_bump after insert or update on public.user_roles
  for each row execute function private.bump_claims_version();

-- Audit triggers on core sensitive tables
create trigger audit after insert or update on public.households
  for each row execute function private.audit_row();
create trigger audit after insert or update on public.residents
  for each row execute function private.audit_row();
create trigger audit after insert or update on public.user_roles
  for each row execute function private.audit_row();
create trigger audit after insert or update on public.estate_settings
  for each row execute function private.audit_row();
