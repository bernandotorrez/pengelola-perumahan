import type { FirebaseWebConfig } from './config';

export type PushState = 'unconfigured' | 'unsupported' | 'denied' | 'off' | 'on';
export type PushPlatform = 'web' | 'ios_pwa';

export function resolvePushState(input: {
  config: FirebaseWebConfig | null;
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  registered: boolean;
}): PushState {
  if (!input.config) return 'unconfigured';
  if (!input.supported || input.permission === 'unsupported') return 'unsupported';
  if (input.permission === 'denied') return 'denied';
  return input.permission === 'granted' && input.registered ? 'on' : 'off';
}

export function isPushSupported(
  scope: Pick<typeof globalThis, 'Notification' | 'navigator'> & { PushManager?: unknown } = globalThis,
): boolean {
  return (
    typeof scope.Notification !== 'undefined' &&
    typeof scope.PushManager !== 'undefined' &&
    typeof scope.navigator !== 'undefined' &&
    'serviceWorker' in scope.navigator
  );
}

export function detectPushPlatform(userAgent: string, standalone: boolean): PushPlatform {
  return standalone && /iPhone|iPad|iPod/i.test(userAgent) ? 'ios_pwa' : 'web';
}

export type EnablePushResult = 'enabled' | 'denied' | 'failed';

export interface EnablePushDeps {
  requestPermission: () => Promise<NotificationPermission>;
  getToken: () => Promise<string | null>;
  registerToken: (token: string) => Promise<void>;
  markRegistered: () => void;
}

/** Permission first, then an FCM token, then the server registration. Never throws. */
export async function enablePush(deps: EnablePushDeps): Promise<EnablePushResult> {
  try {
    const permission = await deps.requestPermission();
    if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'failed';
    const token = await deps.getToken();
    if (!token) return 'failed';
    await deps.registerToken(token);
    deps.markRegistered();
    return 'enabled';
  } catch {
    return 'failed';
  }
}

export interface DisablePushDeps {
  getToken: () => Promise<string | null>;
  unregisterToken: (token: string) => Promise<void>;
  deleteToken: () => Promise<void>;
  markUnregistered: () => void;
}

export async function disablePush(deps: DisablePushDeps): Promise<boolean> {
  try {
    const token = await deps.getToken();
    if (token) await deps.unregisterToken(token);
    await deps.deleteToken();
    deps.markUnregistered();
    return true;
  } catch {
    return false;
  }
}

const markerKey = (userId: string) => `satupagar.push.registered.${userId}`;

export function readRegisteredMarker(userId: string, storage: Pick<Storage, 'getItem'> = localStorage): boolean {
  try {
    return storage.getItem(markerKey(userId)) === '1';
  } catch {
    return false;
  }
}

export function writeRegisteredMarker(
  userId: string,
  registered: boolean,
  storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage,
): void {
  try {
    if (registered) storage.setItem(markerKey(userId), '1');
    else storage.removeItem(markerKey(userId));
  } catch {
    // Storage can be unavailable (private mode); the server row is the source of truth.
  }
}
