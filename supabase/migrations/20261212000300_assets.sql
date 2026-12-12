create table public.assets (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  kind public.asset_kind not null,
  category text,
  description text,
  photo_paths text[] not null default '{}',
  total_quantity integer not null default 1 check (total_quantity >= 1),
  condition public.asset_condition not null default 'good',
  storage_location text,
  is_borrowable boolean not null default true,
  requires_approval boolean not null default true,
  max_days smallint not null default 3 check (max_days between 1 and 30),
  rental_fee bigint not null default 0 check (rental_fee >= 0),
  deposit bigint not null default 0 check (deposit >= 0),
  pic_user_id uuid references auth.users(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'space' or total_quantity = 1),
  unique (estate_id, id)
);

create index assets_estate_active_idx on public.assets (estate_id) where is_active;
create index assets_pic_idx on public.assets (pic_user_id);
create trigger set_updated_at before update on public.assets
  for each row execute function private.set_updated_at();
create trigger audit after insert or update on public.assets
  for each row execute function private.audit_row();

alter table public.assets enable row level security;
revoke all on public.assets from public, anon, authenticated;
grant select on public.assets to authenticated;
grant insert (id, estate_id, name, kind, category, description, photo_paths, total_quantity, condition,
  storage_location, is_borrowable, requires_approval, max_days, rental_fee, deposit, pic_user_id,
  is_active) on public.assets to authenticated;
grant update (name, kind, category, description, photo_paths, total_quantity, condition, storage_location,
  is_borrowable, requires_approval, max_days, rental_fee, deposit, pic_user_id,
  is_active) on public.assets to authenticated;

create function private.can_manage_assets()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.aal2() and (
    private.has_role_fresh('sekretaris') or private.has_role_fresh('super_admin')
  )
$$;
revoke all on function private.can_manage_assets() from public, anon, authenticated;
grant execute on function private.can_manage_assets() to authenticated;

create policy assets_read on public.assets for select to authenticated
  using (estate_id = (select private.estate_id()));
create policy assets_create on public.assets for insert to authenticated
  with check (estate_id = (select private.estate_id()) and (select private.can_manage_assets()));
create policy assets_edit on public.assets for update to authenticated
  using (estate_id = (select private.estate_id()) and (select private.can_manage_assets()))
  with check (estate_id = (select private.estate_id()) and (select private.can_manage_assets()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy assets_media_read on storage.objects for select to authenticated
  using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = (select private.estate_id())::text
    and (storage.foldername(name))[2] = 'assets'
  );
create policy assets_media_create on storage.objects for insert to authenticated
  with check (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = (select private.estate_id())::text
    and name ~ '^[0-9a-f-]{36}/assets/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
    and (select private.can_manage_assets())
  );

create policy assets_media_cleanup on storage.objects for delete to authenticated
  using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = (select private.estate_id())::text
    and (storage.foldername(name))[2] = 'assets'
    and (select private.can_manage_assets())
    and not exists (
      select 1 from public.assets a where a.estate_id = (select private.estate_id())
        and storage.objects.name = any(a.photo_paths)
    )
  );

create function private.asset_photos_valid(p_prefix text, p_paths text[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_paths is not null
    and not exists (
      select 1 from unnest(p_paths) as photo(path)
      where photo.path is null
        or not starts_with(photo.path, p_prefix)
        or not exists (
          select 1 from storage.objects o where o.bucket_id = 'media' and o.name = photo.path
        )
    )
$$;
revoke all on function private.asset_photos_valid(text, text[]) from public, anon, authenticated;

create function private.validate_asset_details()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.pic_user_id is not null and not exists (
    select 1 from public.profiles p where p.id = new.pic_user_id
      and p.estate_id = new.estate_id and p.anonymized_at is null
  ) then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  if (tg_op = 'INSERT' or new.photo_paths is distinct from old.photo_paths)
    and not private.asset_photos_valid(new.estate_id || '/assets/' || new.id || '/', new.photo_paths)
  then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.validate_asset_details() from public, anon, authenticated;

create trigger validate_asset_details before insert or update of pic_user_id, photo_paths
  on public.assets for each row execute function private.validate_asset_details();
