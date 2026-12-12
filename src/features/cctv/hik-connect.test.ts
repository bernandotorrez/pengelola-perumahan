import { describe, expect, it } from 'vitest';
import { hikConnectHref, safeCameraUrl, HIK_CONNECT_STORES } from './hik-connect';

describe('Hik-Connect links', () => {
  it('launches the verified Android package with a Play Store fallback', () => {
    const href = hikConnectHref(null, 'Mozilla/5.0 (Linux; Android 15)');
    expect(href.startsWith('intent:')).toBe(true);
    expect(href).toContain('package=com.connect.enduser;');
    expect(href).toContain(`S.browser_fallback_url=${encodeURIComponent(HIK_CONNECT_STORES.android)};`);
  });

  it('uses the App Store on iOS and the official download site on desktop', () => {
    expect(hikConnectHref(null, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)')).toBe(HIK_CONNECT_STORES.ios);
    expect(hikConnectHref(null, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe(HIK_CONNECT_STORES.official);
  });

  it('uses a configured Hikvision HTTPS link and rejects misleading links', () => {
    expect(hikConnectHref(' https://www.hik-connect.com/ ', 'Android')).toBe('https://www.hik-connect.com/');
    for (const link of ['https://hik-connect.com.example.com', 'https://hik-connect.com@evil.test', 'javascript:alert(0)']) {
      expect(hikConnectHref(link, '')).toBe(HIK_CONNECT_STORES.official);
    }
    expect(safeCameraUrl('https://username:password@example.test')).toBeNull();
    expect(safeCameraUrl('https://example.test/camera')).toBe('https://example.test/camera');
  });
});
