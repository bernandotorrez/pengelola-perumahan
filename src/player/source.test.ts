import { describe, expect, it } from 'vitest';
import { parsePlayerSource } from './source';

describe('parsePlayerSource', () => {
  it('accepts an https address ending in .m3u8', () => {
    expect(parsePlayerSource('?src=https%3A%2F%2Fpub2.hk-opt.com%2FLiveApp%2Fstreams%2F8069.m3u8')).toBe(
      'https://pub2.hk-opt.com/LiveApp/streams/8069.m3u8',
    );
    expect(parsePlayerSource('?src=https://siaran.contoh.id:8443/live/Cam-1.M3U8')).toBe('https://siaran.contoh.id:8443/live/Cam-1.M3U8');
  });

  it.each([
    ['nothing', ''],
    ['an empty source', '?src='],
    ['plain http', '?src=http%3A%2F%2Fsiaran.contoh.id%2Fa.m3u8'],
    ['another scheme', '?src=javascript%3Aalert(1)'],
    ['a data address', '?src=data%3Atext%2Fhtml%2C%3Cscript%3E'],
    ['credentials in the address', '?src=https%3A%2F%2Fadmin%3Asandi%40siaran.contoh.id%2Fa.m3u8'],
    ['a page that is not a playlist', '?src=https%3A%2F%2Fsiaran.contoh.id%2Fa.html'],
    ['a query string', '?src=https%3A%2F%2Fsiaran.contoh.id%2Fa.m3u8%3Ftoken%3D1'],
    ['something that is not an address', '?src=bukan alamat'],
  ])('refuses %s', (_label, search) => {
    expect(parsePlayerSource(search)).toBeNull();
  });
});
