alter table public.blocks add constraint blocks_estate_id_id_key unique (estate_id, id);

create table public.cctv_cameras (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null check (char_length(btrim(name)) > 0),
  location_text text,
  block_id uuid,
  visibility public.camera_visibility not null default 'internal',
  device_serial text,
  channel_no smallint check (channel_no > 0),
  app_link text check (app_link ~* '^https://([a-z0-9-]+\.)*(hik-connect\.com|hikvision\.com)([/?#][^[:space:]\\]*)?$'),
  web_link text check (web_link ~* '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?([/?#][^[:space:]\\]*)?$'),
  stream_url text,
  thumbnail_path text,
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (estate_id, block_id) references public.blocks(estate_id, id)
);

create index cctv_estate_vis_idx on public.cctv_cameras (estate_id, visibility) where is_active;
create index cctv_block_idx on public.cctv_cameras (block_id);

create trigger set_updated_at before update on public.cctv_cameras
  for each row execute function private.set_updated_at();

alter table public.cctv_cameras enable row level security;
revoke all on public.cctv_cameras from public, anon, authenticated;
grant select (id, estate_id, name, location_text, block_id, visibility, channel_no, app_link,
  web_link, sort_order, is_active, created_at, updated_at) on public.cctv_cameras to authenticated;
grant insert (estate_id, name, location_text, block_id, visibility, device_serial, channel_no,
  app_link, web_link, sort_order, is_active) on public.cctv_cameras to authenticated;
grant update (name, location_text, block_id, visibility, device_serial, channel_no, app_link,
  web_link, sort_order, is_active) on public.cctv_cameras to authenticated;
grant delete on public.cctv_cameras to authenticated;

create or replace function private.can_manage_cameras()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.aal2() and (
    private.has_role_fresh('super_admin') or private.has_role_fresh('sekretaris')
  )
$$;

revoke all on function private.can_manage_cameras() from public, anon, authenticated;
grant execute on function private.can_manage_cameras() to authenticated;

create policy cctv_cameras_select on public.cctv_cameras for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (((select private.is_board()) and (select private.aal2())) or (select private.has_role('security')))
  );

create policy cctv_cameras_insert on public.cctv_cameras for insert to authenticated
  with check (estate_id = (select private.estate_id()) and (select private.can_manage_cameras()));

create policy cctv_cameras_update on public.cctv_cameras for update to authenticated
  using (estate_id = (select private.estate_id()) and (select private.can_manage_cameras()))
  with check (estate_id = (select private.estate_id()) and (select private.can_manage_cameras()));

create policy cctv_cameras_delete on public.cctv_cameras for delete to authenticated
  using (estate_id = (select private.estate_id()) and (select private.can_manage_cameras()));

create or replace function public.list_cameras()
returns table (
  id uuid, name text, location_text text, block_code text, visibility public.camera_visibility,
  channel_no smallint, app_link text, web_link text
)
language sql stable security definer set search_path = ''
as $$
  select camera.id, camera.name, camera.location_text, block.code, camera.visibility,
    camera.channel_no, camera.app_link, camera.web_link
  from public.cctv_cameras camera
  left join public.blocks block on block.id = camera.block_id and block.estate_id = camera.estate_id
  where camera.estate_id = (select private.estate_id())
    and camera.is_active
    and (
      ((select private.is_board()) and (select private.aal2()))
      or (select private.has_role('security'))
      or (camera.visibility = 'public' and (select private.has_role('warga')))
    )
  order by camera.sort_order, camera.name, camera.id
$$;

create or replace function public.list_cameras_for_admin()
returns table (
  id uuid, name text, location_text text, block_id uuid, visibility public.camera_visibility,
  device_serial text, channel_no smallint, app_link text, web_link text, sort_order smallint,
  is_active boolean
)
language sql stable security definer set search_path = ''
as $$
  select camera.id, camera.name, camera.location_text, camera.block_id, camera.visibility,
    camera.device_serial, camera.channel_no, camera.app_link, camera.web_link, camera.sort_order,
    camera.is_active
  from public.cctv_cameras camera
  where camera.estate_id = (select private.estate_id())
    and (select private.is_board())
    and (select private.aal2())
  order by camera.sort_order, camera.name, camera.id
$$;

revoke all on function public.list_cameras() from public, anon, authenticated;
revoke all on function public.list_cameras_for_admin() from public, anon, authenticated;
grant execute on function public.list_cameras() to authenticated;
grant execute on function public.list_cameras_for_admin() to authenticated;
