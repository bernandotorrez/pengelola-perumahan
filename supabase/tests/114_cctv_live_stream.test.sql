begin;
set search_path = public, extensions;
select plan(19);

-- super_admin ...101, sekretaris ...107, warga C-12 ...111, security ...109; estate kir2.
do $$
begin
  perform set_config('test.super', '11111111-1111-1111-1111-111111111101', true);
  perform set_config('test.sek', '11111111-1111-1111-1111-111111111107', true);
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('test.sec', '11111111-1111-1111-1111-111111111109', true);
end $$;

select tests.authenticate_as(current_setting('test.sek')::uuid, 'aal2');

-- ---- embed mode
select lives_ok($$insert into public.cctv_cameras (estate_id, name, visibility, stream_mode, stream_host, stream_port, stream_path)
  values ('00000000-0000-0000-0000-000000000001', 'Bundaran Uji', 'public', 'embed', 'cctv.contoh.id', 443, '/embed/uji.html?x=1')$$,
  'a manager saves an embed address');
select lives_ok($$insert into public.cctv_cameras (estate_id, name, visibility, stream_mode, stream_host)
  values ('00000000-0000-0000-0000-000000000001', 'Tanpa Port', 'public', 'embed', '203.0.113.10')$$,
  'a bare host or IPv4 is enough');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'embed', 'https://cctv.contoh.id')$$,
  '23514', null, 'the host cannot carry a scheme');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'embed', 'admin:sandi@cctv.contoh.id')$$,
  '23514', null, 'the host cannot carry credentials');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host, stream_port)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'embed', 'cctv.contoh.id', 70000)$$,
  '23514', null, 'the port must be 1 to 65535');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host, stream_path)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'embed', 'cctv.contoh.id', '/a b')$$,
  '23514', null, 'the path cannot hold spaces');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host, stream_path)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'embed', 'cctv.contoh.id', 'tanpa-garis-miring')$$,
  '23514', null, 'the path starts with a slash');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'embed')$$,
  '23514', null, 'a mode without a host is refused');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_port)
  values ('00000000-0000-0000-0000-000000000001', 'X', 443)$$,
  '23514', null, 'a port without a mode and host is refused');

-- ---- gateway mode
select lives_ok($$insert into public.cctv_cameras (estate_id, name, visibility, stream_mode, stream_host, stream_port, stream_gateway, stream_name)
  values ('00000000-0000-0000-0000-000000000001', 'Gerbang Gateway', 'public', 'gateway', 'gateway.contoh.id', 8443, 'go2rtc', 'gerbang_utama')$$,
  'a manager saves a gateway stream');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host, stream_gateway)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'gateway', 'gateway.contoh.id', 'go2rtc')$$,
  '23514', null, 'a gateway stream needs a stream name');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host, stream_gateway, stream_name)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'gateway', 'gateway.contoh.id', 'vlc', 'cam1')$$,
  '23514', null, 'only go2rtc and MediaMTX are known gateways');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host, stream_gateway, stream_name)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'gateway', 'gateway.contoh.id', 'go2rtc', 'cam 1/../x')$$,
  '23514', null, 'the stream name cannot hold spaces or slashes');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host, stream_path, stream_gateway, stream_name)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'gateway', 'gateway.contoh.id', '/x', 'go2rtc', 'cam1')$$,
  '23514', null, 'a gateway stream has no path');
select throws_ok($$insert into public.cctv_cameras (estate_id, name, stream_mode, stream_host, stream_name)
  values ('00000000-0000-0000-0000-000000000001', 'X', 'embed', 'cctv.contoh.id', 'cam1')$$,
  '23514', null, 'an embed address has no stream name');

select is((select stream_mode || ':' || stream_host || ':' || stream_port || stream_path from public.list_cameras_for_admin() where name = 'Bundaran Uji'),
  'embed:cctv.contoh.id:443/embed/uji.html?x=1', 'the administration list returns the live address');
select tests.clear_auth();

-- ---- who sees the address
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is((select stream_gateway || ':' || stream_name from public.list_cameras() where name = 'Gerbang Gateway'), 'go2rtc:gerbang_utama', 'a resident gets the gateway details of a public camera');
select lives_ok($$update public.cctv_cameras set stream_host = 'jahat.example' where name = 'Bundaran Uji'$$, 'a resident''s update runs but finds no row of theirs');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.sek')::uuid, 'aal2');
select is((select stream_host from public.list_cameras_for_admin() where name = 'Bundaran Uji'), 'cctv.contoh.id', 'and the live address is unchanged');
select tests.clear_auth();

select * from finish();
rollback;
