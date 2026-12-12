-- Migration 010100: Facility register with condition, photos and location (docs/01 F15 BR15.1, 04 §16, 05 §4, T4.01)

-- Operations management is limited to the secretary and super admin with a fresh MFA session (05 §4).
create function private.is_operations_manager()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.aal2() and (
    private.has_role_fresh('sekretaris') or private.has_role_fresh('super_admin')
  )
$$;

-- Facilities and schedules are readable by the board and by security guards (05 §4).
create function private.can_view_operations()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_board() or private.has_role('security')
$$;
revoke all on function private.is_operations_manager(), private.can_view_operations()
  from public, anon, authenticated;
grant execute on function private.is_operations_manager(), private.can_view_operations() to authenticated;

create table public.facilities (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  type public.facility_type not null,
  block_id uuid references public.blocks(id),
  location_text text check (char_length(location_text) <= 200),
  condition public.facility_condition not null default 'good',
  photo_paths text[] not null default '{}' check (cardinality(photo_paths) <= 5),
  notes text check (char_length(notes) <= 1000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (estate_id, id)
);
create index facilities_estate_type_idx on public.facilities (estate_id, type) where is_active;
create index facilities_block_idx on public.facilities (block_id);

create trigger set_updated_at before update on public.facilities
  for each row execute function private.set_updated_at();
create trigger audit after insert or update on public.facilities
  for each row execute function private.audit_row();

alter table public.facilities enable row level security;
revoke all on public.facilities from public, anon, authenticated;
grant select on public.facilities to authenticated;
grant insert (id, estate_id, name, type, block_id, location_text, condition, photo_paths, notes, is_active)
  on public.facilities to authenticated;
grant update (name, type, block_id, location_text, condition, photo_paths, notes, is_active)
  on public.facilities to authenticated;

create policy facilities_read on public.facilities for select to authenticated
  using (estate_id = (select private.estate_id()) and (select private.can_view_operations()));
create policy facilities_create on public.facilities for insert to authenticated
  with check (estate_id = (select private.estate_id()) and (select private.is_operations_manager()));
create policy facilities_edit on public.facilities for update to authenticated
  using (estate_id = (select private.estate_id()) and (select private.is_operations_manager()))
  with check (estate_id = (select private.estate_id()) and (select private.is_operations_manager()));

create function private.validate_facility()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.block_id is not null and not exists (
    select 1 from public.blocks b where b.id = new.block_id and b.estate_id = new.estate_id
  ) then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  if (tg_op = 'INSERT' or new.photo_paths is distinct from old.photo_paths)
    and not private.asset_photos_valid(new.estate_id || '/facilities/' || new.id || '/', new.photo_paths)
  then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.validate_facility() from public, anon, authenticated;
create trigger validate_facility before insert or update on public.facilities
  for each row execute function private.validate_facility();

-- Photos live in the private "media" bucket under {estate}/facilities/{facility}/{uuid}.{ext}.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy facility_media_read on storage.objects for select to authenticated
  using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = (select private.estate_id())::text
    and (storage.foldername(name))[2] = 'facilities'
    and (select private.can_view_operations())
  );
create policy facility_media_create on storage.objects for insert to authenticated
  with check (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = (select private.estate_id())::text
    and name ~ '^[0-9a-f-]{36}/facilities/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
    and (select private.is_operations_manager())
  );
create policy facility_media_cleanup on storage.objects for delete to authenticated
  using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = (select private.estate_id())::text
    and (storage.foldername(name))[2] = 'facilities'
    and (select private.is_operations_manager())
    and not exists (
      select 1 from public.facilities f where f.estate_id = (select private.estate_id())
        and storage.objects.name = any(f.photo_paths)
    )
  );
