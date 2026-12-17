-- Third way to show a camera live: a direct HLS stream (an https address ending in .m3u8). The app plays it in a
-- small player page of its own (see player.html), isolated from the rest of the app. The address is stored like
-- the embed address (host, port, path); the path must end in .m3u8 and carries no query string, so no token or
-- password can be kept in it.
do $$
declare
  v_name text;
begin
  for v_name in
    select conname from pg_constraint
    where conrelid = 'public.cctv_cameras'::regclass
      and contype = 'c'
      and (conname = 'cctv_stream_shape'
           or pg_get_constraintdef(oid) like '%stream_mode%embed%gateway%'
              and pg_get_constraintdef(oid) not like '%stream_host%')
  loop
    execute format('alter table public.cctv_cameras drop constraint %I', v_name);
  end loop;
end $$;

alter table public.cctv_cameras
  add constraint cctv_stream_mode_check check (stream_mode in ('embed', 'gateway', 'hls')),
  add constraint cctv_stream_shape check (
    (stream_mode is null and stream_host is null and stream_port is null and stream_path is null
       and stream_gateway is null and stream_name is null)
    or (stream_mode = 'embed' and stream_host is not null and stream_gateway is null and stream_name is null)
    or (stream_mode = 'hls' and stream_host is not null and stream_gateway is null and stream_name is null
       and stream_path is not null and stream_path ~* '^/[^?#]*\.m3u8$')
    or (stream_mode = 'gateway' and stream_host is not null and stream_gateway is not null
       and stream_name is not null and stream_path is null)
  );
