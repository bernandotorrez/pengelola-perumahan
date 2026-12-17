-- Live view of a camera inside the app, in one of two ways chosen per camera:
--   embed   : the admin gives host/IP, port and path of an HTTPS page that is made to be framed
--             (a public "embed.html" for example); residents open it in a sandboxed iframe.
--   gateway : the estate runs a small stream gateway (go2rtc or MediaMTX) that turns the camera's RTSP into a web
--             player; the admin gives the gateway's host/IP, port and the stream name, and the app opens the
--             gateway's own player page.
-- The address is stored in parts and always read as https://, so a plain-http address can never be saved.
-- Credentials do not belong in the address and are refused by the host/path/name checks (no "@", no spaces).
alter table public.cctv_cameras
  add column stream_mode text
    check (stream_mode in ('embed', 'gateway')),
  add column stream_host text
    check (stream_host ~* '^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$'),
  add column stream_port integer
    check (stream_port between 1 and 65535),
  add column stream_path text
    check (stream_path ~ '^/[^[:space:]\\#@]*$' and char_length(stream_path) <= 300),
  add column stream_gateway text
    check (stream_gateway in ('go2rtc', 'mediamtx')),
  add column stream_name text
    check (stream_name ~ '^[A-Za-z0-9._-]{1,100}$'),
  add constraint cctv_stream_shape check (
    (stream_mode is null and stream_host is null and stream_port is null and stream_path is null
       and stream_gateway is null and stream_name is null)
    or (stream_mode = 'embed' and stream_host is not null and stream_gateway is null and stream_name is null)
    or (stream_mode = 'gateway' and stream_host is not null and stream_gateway is not null
       and stream_name is not null and stream_path is null)
  );

grant insert (stream_mode, stream_host, stream_port, stream_path, stream_gateway, stream_name)
  on public.cctv_cameras to authenticated;
grant update (stream_mode, stream_host, stream_port, stream_path, stream_gateway, stream_name)
  on public.cctv_cameras to authenticated;

drop function public.list_cameras();
create function public.list_cameras()
returns table (
  id uuid, name text, location_text text, block_code text, visibility public.camera_visibility,
  channel_no smallint, app_link text, web_link text,
  stream_mode text, stream_host text, stream_port integer, stream_path text, stream_gateway text, stream_name text
)
language sql stable security definer set search_path = ''
as $$
  select camera.id, camera.name, camera.location_text, block.code, camera.visibility,
    camera.channel_no, camera.app_link, camera.web_link,
    camera.stream_mode, camera.stream_host, camera.stream_port, camera.stream_path,
    camera.stream_gateway, camera.stream_name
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

drop function public.list_cameras_for_admin();
create function public.list_cameras_for_admin()
returns table (
  id uuid, name text, location_text text, block_id uuid, visibility public.camera_visibility,
  device_serial text, channel_no smallint, app_link text, web_link text, sort_order smallint,
  is_active boolean, stream_mode text, stream_host text, stream_port integer, stream_path text,
  stream_gateway text, stream_name text
)
language sql stable security definer set search_path = ''
as $$
  select camera.id, camera.name, camera.location_text, camera.block_id, camera.visibility,
    camera.device_serial, camera.channel_no, camera.app_link, camera.web_link, camera.sort_order,
    camera.is_active, camera.stream_mode, camera.stream_host, camera.stream_port, camera.stream_path,
    camera.stream_gateway, camera.stream_name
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
