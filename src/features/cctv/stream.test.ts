import { describe, expect, it } from 'vitest';
import {
  effectiveStreamMode, isLocalNetworkHost, parseStreamInput, streamFrameSandbox, streamSourceUrl, streamUrl,
  type StreamAddress,
} from './stream';

const none: StreamAddress = {
  stream_mode: null, stream_host: null, stream_port: null, stream_path: null, stream_gateway: null, stream_name: null,
};
const embed = (over: Partial<StreamAddress>): StreamAddress => ({ ...none, stream_mode: 'embed', ...over });
const hls = (over: Partial<StreamAddress>): StreamAddress => ({ ...none, stream_mode: 'hls', ...over });
const gateway = (over: Partial<StreamAddress>): StreamAddress => ({ ...none, stream_mode: 'gateway', ...over });

describe('streamUrl', () => {
  it('embed: builds an https address from host, port and path', () => {
    expect(streamUrl(embed({ stream_host: 'cctv.contoh.id', stream_port: 8443, stream_path: '/embed/a.html' }))).toBe(
      'https://cctv.contoh.id:8443/embed/a.html',
    );
  });

  it('embed: leaves out the default port and defaults the path to a slash', () => {
    expect(streamUrl(embed({ stream_host: 'cctv.contoh.id', stream_port: 443 }))).toBe('https://cctv.contoh.id/');
    expect(streamUrl(embed({ stream_host: '203.0.113.10', stream_path: '/x?y=1' }))).toBe('https://203.0.113.10/x?y=1');
  });

  it('gateway go2rtc: opens its player page for the stream', () => {
    expect(streamUrl(gateway({ stream_host: 'gw.contoh.id', stream_port: 1984, stream_gateway: 'go2rtc', stream_name: 'gerbang_utama' }))).toBe(
      'https://gw.contoh.id:1984/stream.html?src=gerbang_utama',
    );
  });

  it('gateway MediaMTX: opens the stream page named after the path', () => {
    expect(streamUrl(gateway({ stream_host: 'gw.contoh.id', stream_gateway: 'mediamtx', stream_name: 'pos-1' }))).toBe(
      'https://gw.contoh.id/pos-1/',
    );
  });

  it('hls: opens the app\'s own player page with the stream address as its source', () => {
    const address = hls({ stream_host: 'pub2.hk-opt.com', stream_path: '/LiveApp/streams/806970033882204083458834.m3u8' });
    expect(streamUrl(address)).toBe(
      '/player.html?src=https%3A%2F%2Fpub2.hk-opt.com%2FLiveApp%2Fstreams%2F806970033882204083458834.m3u8',
    );
    expect(streamSourceUrl(address)).toBe('https://pub2.hk-opt.com/LiveApp/streams/806970033882204083458834.m3u8');
  });

  it('hls: is null without a path', () => {
    expect(streamUrl(hls({ stream_host: 'pub2.hk-opt.com' }))).toBeNull();
  });

  it('is null without a mode or a host, or for a gateway without a name', () => {
    expect(streamUrl(none)).toBeNull();
    expect(streamUrl(embed({ stream_host: '' }))).toBeNull();
    expect(streamUrl({ ...none, stream_host: 'cctv.contoh.id' })).toBeNull();
    expect(streamUrl(gateway({ stream_host: 'gw.contoh.id', stream_gateway: 'go2rtc' }))).toBeNull();
  });
});

describe('an HLS playlist saved as an embedded page', () => {
  const legacy = embed({ stream_host: 'pub2.hk-opt.com', stream_path: '/LiveApp/streams/8069.m3u8' });

  it('is played as HLS, since a frame pointed at it would only try to download the file', () => {
    expect(effectiveStreamMode(legacy)).toBe('hls');
    expect(streamUrl(legacy)).toBe('/player.html?src=' + encodeURIComponent('https://pub2.hk-opt.com/LiveApp/streams/8069.m3u8'));
    expect(streamSourceUrl(legacy)).toBe('https://pub2.hk-opt.com/LiveApp/streams/8069.m3u8');
  });

  it('leaves a real embedded page alone', () => {
    expect(effectiveStreamMode(embed({ stream_host: 'cctv.contoh.id', stream_path: '/embed.html?src=a.m3u8' }))).toBe('embed');
    expect(effectiveStreamMode(none)).toBeNull();
  });
});

describe('streamFrameSandbox', () => {
  it('gives an embedded page or gateway player its own origin but no way to navigate the app', () => {
    for (const mode of ['embed', 'gateway']) {
      const value = streamFrameSandbox(mode);
      expect(value).toContain('allow-scripts');
      expect(value).toContain('allow-same-origin');
      expect(value).not.toContain('allow-top-navigation');
    }
  });

  it('keeps the HLS player, which is served from the app\'s own origin, in an opaque origin', () => {
    expect(streamFrameSandbox('hls')).toBe('allow-scripts');
  });
});

describe('isLocalNetworkHost', () => {
  it.each(['localhost', '127.0.0.1', '10.1.2.3', '192.168.1.64', '172.16.0.9', '172.31.255.1', 'kamera.local'])(
    'treats %s as a local address',
    (host) => expect(isLocalNetworkHost(host)).toBe(true),
  );
  it.each(['cctv.contoh.id', '203.0.113.10', '172.32.0.1', '8.8.8.8'])('treats %s as reachable from outside', (host) =>
    expect(isLocalNetworkHost(host)).toBe(false),
  );
});

describe('parseStreamInput', () => {
  const blank = { mode: '', host: '', port: '', path: '', gateway: 'go2rtc', name: '' };

  it('mode none clears everything, whatever is left in the fields', () => {
    expect(parseStreamInput({ ...blank, mode: '', host: 'sisa.contoh.id', path: '/x' })).toEqual({
      ok: true,
      value: none,
    });
  });

  it('embed: accepts a host alone, a host with port and path', () => {
    expect(parseStreamInput({ ...blank, mode: 'embed', host: 'cctv.contoh.id' })).toEqual({
      ok: true,
      value: embed({ stream_host: 'cctv.contoh.id' }),
    });
    expect(parseStreamInput({ ...blank, mode: 'embed', host: ' 203.0.113.10 ', port: '8443', path: '/live.html' })).toEqual({
      ok: true,
      value: embed({ stream_host: '203.0.113.10', stream_port: 8443, stream_path: '/live.html' }),
    });
  });

  it('embed: splits a pasted https address into its parts', () => {
    expect(parseStreamInput({ ...blank, mode: 'embed', host: 'https://cctv.balitower.co.id/Bendungan-Hilir/embed.html?a=1' })).toEqual({
      ok: true,
      value: embed({ stream_host: 'cctv.balitower.co.id', stream_path: '/Bendungan-Hilir/embed.html?a=1' }),
    });
    expect(parseStreamInput({ ...blank, mode: 'embed', host: 'https://cctv.contoh.id:8443/a' })).toEqual({
      ok: true,
      value: embed({ stream_host: 'cctv.contoh.id', stream_port: 8443, stream_path: '/a' }),
    });
  });

  it('embed: refuses plain http, credentials, spaces and bad ports and paths', () => {
    expect(parseStreamInput({ ...blank, mode: 'embed', host: 'http://cctv.contoh.id' })).toMatchObject({ ok: false, errors: { stream_host: 'https_only' } });
    expect(parseStreamInput({ ...blank, mode: 'embed', host: 'https://admin:sandi@cctv.contoh.id/a' })).toMatchObject({ ok: false, errors: { stream_host: 'host' } });
    expect(parseStreamInput({ ...blank, mode: 'embed', host: 'cctv contoh' })).toMatchObject({ ok: false, errors: { stream_host: 'host' } });
    expect(parseStreamInput({ ...blank, mode: 'embed', host: 'cctv.contoh.id', port: '70000' })).toMatchObject({ ok: false, errors: { stream_port: 'port' } });
    expect(parseStreamInput({ ...blank, mode: 'embed', host: 'cctv.contoh.id', port: 'abc' })).toMatchObject({ ok: false, errors: { stream_port: 'port' } });
    expect(parseStreamInput({ ...blank, mode: 'embed', host: 'cctv.contoh.id', path: 'tanpa-garis' })).toMatchObject({ ok: false, errors: { stream_path: 'path' } });
    expect(parseStreamInput({ ...blank, mode: 'embed', host: 'cctv.contoh.id', path: '/a b' })).toMatchObject({ ok: false, errors: { stream_path: 'path' } });
  });

  it('embed: a playlist address is kept as an HLS stream instead of an embedded page', () => {
    expect(parseStreamInput({ ...blank, mode: 'embed', host: 'https://pub2.hk-opt.com/LiveApp/streams/8069.m3u8' })).toEqual({
      ok: true,
      value: hls({ stream_host: 'pub2.hk-opt.com', stream_path: '/LiveApp/streams/8069.m3u8' }),
    });
    expect(parseStreamInput({ ...blank, mode: 'embed', host: 'siaran.contoh.id', path: '/live/a.m3u8?token=1' })).toMatchObject({
      ok: false, errors: { stream_path: 'hls_path' },
    });
  });

  it('hls: needs a path ending in .m3u8 with no query, and splits a pasted address', () => {
    expect(parseStreamInput({ ...blank, mode: 'hls', host: 'https://pub2.hk-opt.com/LiveApp/streams/8069.m3u8' })).toEqual({
      ok: true,
      value: hls({ stream_host: 'pub2.hk-opt.com', stream_path: '/LiveApp/streams/8069.m3u8' }),
    });
    expect(parseStreamInput({ ...blank, mode: 'hls', host: 'siaran.contoh.id', port: '8443', path: '/live/Cam-1.M3U8' })).toEqual({
      ok: true,
      value: hls({ stream_host: 'siaran.contoh.id', stream_port: 8443, stream_path: '/live/Cam-1.M3U8' }),
    });
    expect(parseStreamInput({ ...blank, mode: 'hls', host: 'siaran.contoh.id' })).toMatchObject({ ok: false, errors: { stream_path: 'hls_path' } });
    expect(parseStreamInput({ ...blank, mode: 'hls', host: 'siaran.contoh.id', path: '/live/index.html' })).toMatchObject({ ok: false, errors: { stream_path: 'hls_path' } });
    expect(parseStreamInput({ ...blank, mode: 'hls', host: 'https://siaran.contoh.id/a.m3u8?token=rahasia' })).toMatchObject({ ok: false, errors: { stream_path: 'hls_path' } });
    expect(parseStreamInput({ ...blank, mode: 'hls', host: 'http://siaran.contoh.id/a.m3u8' })).toMatchObject({ ok: false, errors: { stream_host: 'https_only' } });
  });

  it('a chosen mode needs a host', () => {
    expect(parseStreamInput({ ...blank, mode: 'embed' })).toMatchObject({ ok: false, errors: { stream_host: 'host_required' } });
    expect(parseStreamInput({ ...blank, mode: 'gateway', name: 'cam1' })).toMatchObject({ ok: false, errors: { stream_host: 'host_required' } });
  });

  it('gateway: needs a gateway kind and a stream name, and ignores the path', () => {
    expect(parseStreamInput({ ...blank, mode: 'gateway', host: 'gw.contoh.id', port: '1984', gateway: 'go2rtc', name: 'gerbang_utama', path: '/sisa' })).toEqual({
      ok: true,
      value: gateway({ stream_host: 'gw.contoh.id', stream_port: 1984, stream_gateway: 'go2rtc', stream_name: 'gerbang_utama' }),
    });
    expect(parseStreamInput({ ...blank, mode: 'gateway', host: 'gw.contoh.id', gateway: 'mediamtx' })).toMatchObject({ ok: false, errors: { stream_name: 'name_required' } });
    expect(parseStreamInput({ ...blank, mode: 'gateway', host: 'gw.contoh.id', name: 'cam 1/../x' })).toMatchObject({ ok: false, errors: { stream_name: 'name' } });
    expect(parseStreamInput({ ...blank, mode: 'gateway', host: 'gw.contoh.id', name: 'cam1', gateway: 'vlc' })).toMatchObject({ ok: false, errors: { stream_gateway: 'gateway' } });
    expect(parseStreamInput({ ...blank, mode: 'gateway', host: 'http://gw.contoh.id', name: 'cam1' })).toMatchObject({ ok: false, errors: { stream_host: 'https_only' } });
  });

  it('an unknown mode is refused', () => {
    expect(parseStreamInput({ ...blank, mode: 'rtsp', host: 'x.contoh.id' })).toMatchObject({ ok: false, errors: { stream_mode: 'mode' } });
  });
});
