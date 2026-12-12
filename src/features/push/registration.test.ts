import { describe, expect, it, vi } from 'vitest';
import type { FirebaseWebConfig } from './config';
import {
  detectPushPlatform,
  disablePush,
  enablePush,
  isPushSupported,
  readRegisteredMarker,
  resolvePushState,
  writeRegisteredMarker,
} from './registration';

const config: FirebaseWebConfig = {
  apiKey: 'k', projectId: 'p', messagingSenderId: '1', appId: 'a', vapidKey: 'v',
};

describe('resolvePushState', () => {
  const base = { config, supported: true, permission: 'default' as const, registered: false };

  it('reports unconfigured before anything else', () => {
    expect(resolvePushState({ ...base, config: null, supported: false })).toBe('unconfigured');
  });

  it('reports unsupported, denied, off and on', () => {
    expect(resolvePushState({ ...base, supported: false })).toBe('unsupported');
    expect(resolvePushState({ ...base, permission: 'unsupported' })).toBe('unsupported');
    expect(resolvePushState({ ...base, permission: 'denied' })).toBe('denied');
    expect(resolvePushState(base)).toBe('off');
    expect(resolvePushState({ ...base, permission: 'granted' })).toBe('off');
    expect(resolvePushState({ ...base, permission: 'granted', registered: true })).toBe('on');
  });
});

describe('enablePush', () => {
  function deps(overrides = {}) {
    return {
      requestPermission: vi.fn(() => Promise.resolve('granted' as NotificationPermission)),
      getToken: vi.fn(() => Promise.resolve('fcm-token')),
      registerToken: vi.fn(() => Promise.resolve()),
      markRegistered: vi.fn(),
      ...overrides,
    };
  }

  it('registers the token once permission is granted', async () => {
    const d = deps();
    await expect(enablePush(d)).resolves.toBe('enabled');
    expect(d.registerToken).toHaveBeenCalledWith('fcm-token');
    expect(d.markRegistered).toHaveBeenCalledTimes(1);
  });

  it('does not ask for a token when permission is denied', async () => {
    const d = deps({ requestPermission: vi.fn(() => Promise.resolve('denied' as NotificationPermission)) });
    await expect(enablePush(d)).resolves.toBe('denied');
    expect(d.getToken).not.toHaveBeenCalled();
    expect(d.markRegistered).not.toHaveBeenCalled();
  });

  it('treats a dismissed prompt and a missing token as failures', async () => {
    const dismissed = deps({ requestPermission: vi.fn(() => Promise.resolve('default' as NotificationPermission)) });
    await expect(enablePush(dismissed)).resolves.toBe('failed');
    const noToken = deps({ getToken: vi.fn(() => Promise.resolve(null)) });
    await expect(enablePush(noToken)).resolves.toBe('failed');
    expect(noToken.registerToken).not.toHaveBeenCalled();
  });

  it('never throws and does not mark a registration that failed on the server', async () => {
    const d = deps({ registerToken: vi.fn(() => Promise.reject(new Error('rpc'))) });
    await expect(enablePush(d)).resolves.toBe('failed');
    expect(d.markRegistered).not.toHaveBeenCalled();
  });
});

describe('disablePush', () => {
  it('unregisters the token and deletes it from FCM', async () => {
    const d = {
      getToken: vi.fn(() => Promise.resolve('fcm-token')),
      unregisterToken: vi.fn(() => Promise.resolve()),
      deleteToken: vi.fn(() => Promise.resolve()),
      markUnregistered: vi.fn(),
    };
    await expect(disablePush(d)).resolves.toBe(true);
    expect(d.unregisterToken).toHaveBeenCalledWith('fcm-token');
    expect(d.deleteToken).toHaveBeenCalledTimes(1);
    expect(d.markUnregistered).toHaveBeenCalledTimes(1);
  });

  it('reports failure without clearing the marker', async () => {
    const d = {
      getToken: vi.fn(() => Promise.reject(new Error('offline'))),
      unregisterToken: vi.fn(),
      deleteToken: vi.fn(),
      markUnregistered: vi.fn(),
    };
    await expect(disablePush(d)).resolves.toBe(false);
    expect(d.markUnregistered).not.toHaveBeenCalled();
  });
});

describe('platform and storage helpers', () => {
  it('detects the iOS home-screen app', () => {
    expect(detectPushPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', true)).toBe('ios_pwa');
    expect(detectPushPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', false)).toBe('web');
    expect(detectPushPlatform('Mozilla/5.0 (Linux; Android 14)', true)).toBe('web');
  });

  it('requires Notification, PushManager and service workers', () => {
    const navigatorWithWorker = { serviceWorker: {} } as unknown as Navigator;
    expect(isPushSupported({ Notification: {} as never, PushManager: {}, navigator: navigatorWithWorker })).toBe(true);
    expect(isPushSupported({ Notification: {} as never, navigator: navigatorWithWorker })).toBe(false);
    expect(isPushSupported({ Notification: undefined as never, PushManager: {}, navigator: navigatorWithWorker })).toBe(false);
  });

  it('stores a per-user marker and tolerates broken storage', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    };
    writeRegisteredMarker('u1', true, storage);
    expect(readRegisteredMarker('u1', storage)).toBe(true);
    expect(readRegisteredMarker('u2', storage)).toBe(false);
    writeRegisteredMarker('u1', false, storage);
    expect(readRegisteredMarker('u1', storage)).toBe(false);

    const broken = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
      removeItem: () => { throw new Error('blocked'); },
    };
    expect(readRegisteredMarker('u1', broken)).toBe(false);
    expect(() => writeRegisteredMarker('u1', true, broken)).not.toThrow();
  });
});
