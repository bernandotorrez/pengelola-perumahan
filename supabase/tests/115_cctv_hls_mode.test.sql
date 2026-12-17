begin;
set search_path = public, extensions;
select plan(11);

-- sekretaris ...107, warga C-12 ...111; estate kir2.
do $$
begin
  perform set_config('test.sek', '11111111-1111-1111-1111-111111111107', true);
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
end $$;

select tests.authenticate_as(current_setting('test.sek')::uuid, 'aal2');

select lives_ok($$insert into public.cctv_cameras (estate_id, name, visibility, stream_mode, stream_host, stream_path)
  values ('00000000-0000-0000-0000-000000000001', 'Siaran HLS', 'public', 'hls', 'pub2.hk-opt.com', '/LiveApp/streams/806970033882204083458834.m3u8')$$,
  'a manager saves a direct HLS stream');
select lives_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host, stream_port, stream_path)
  values ('00000000-0000-0000-0000-000000000001', 'HLS Port', 'hls', 'siaran.contoh.id', 8443, '/live/Cam-1.M3U8')$$,
  'a port and an upper-case extension are fine');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'hls', 'siaran.contoh.id')$$,
  '23514', null, 'an HLS stream needs a path');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host, stream_path)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'hls', 'siaran.contoh.id', '/live/index.html')$$,
  '23514', null, 'the path must end in .m3u8');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host, stream_path)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'hls', 'siaran.contoh.id', '/live/a.m3u8?token=rahasia')$$,
  '23514', null, 'no query string, so no token is kept in the address');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host, stream_path, stream_name)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'hls', 'siaran.contoh.id', '/a.m3u8', 'cam1')$$,
  '23514', null, 'an HLS stream has no stream name');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host, stream_path)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'rtsp', 'siaran.contoh.id', '/a.m3u8')$$,
  '23514', null, 'an unknown mode is still refused');
select lives_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host, stream_path)
  values ('00000000-0000-0000-0000-000000000001', 'Embed Biasa', 'embed', 'cctv.contoh.id', '/embed.html?x=1')$$,
  'embed keeps its query string');
select is((select stream_mode || ':' || stream_host || stream_path from public.list_cameras_for_admin() where name = 'Siaran HLS'),
  'hls:pub2.hk-opt.com/LiveApp/streams/806970033882204083458834.m3u8', 'the administration list returns the HLS address');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is((select stream_mode from public.list_cameras() where name = 'Siaran HLS'), 'hls', 'a resident gets the mode of a public camera');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.sek')::uuid, 'aal2');
select lives_ok($$update public.cctv_cameras set stream_mode = 'embed' where name = 'Siaran HLS'$$, 'switching a camera from hls to embed keeps the same host and path');
select tests.clear_auth();

select * from finish();
rollback;
