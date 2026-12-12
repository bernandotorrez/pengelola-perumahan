import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/app/i18n';
import * as api from './api';
import * as firebase from './firebase';
import { PushRegistrationSection } from './PushRegistrationSection';

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ session: { user: { id: 'user-1' } } }),
}));
vi.mock('./firebase', () => ({ getFcmToken: vi.fn(), deleteFcmToken: vi.fn() }));
vi.mock('./api', () => ({ registerDeviceToken: vi.fn(), unregisterDeviceToken: vi.fn() }));

const FIREBASE_ENV = {
  VITE_FIREBASE_API_KEY: 'key',
  VITE_FIREBASE_PROJECT_ID: 'proj',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
  VITE_FIREBASE_VAPID_KEY: 'vapid',
};

function stubBrowserPush(permission: NotificationPermission, requestResult: NotificationPermission = 'granted') {
  vi.stubGlobal('Notification', Object.assign(vi.fn(), { permission, requestPermission: vi.fn(() => Promise.resolve(requestResult)) }));
  vi.stubGlobal('PushManager', class {});
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistration: vi.fn(() => Promise.resolve({ scope: '/' })) },
  });
}

describe('PushRegistrationSection', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('shows the not-configured state and no switch when VITE_FIREBASE_* is absent', () => {
    // A developer's .env.local may define real values; this case needs them empty.
    for (const key of Object.keys(FIREBASE_ENV)) vi.stubEnv(key, '');
    render(<PushRegistrationSection />);
    expect(screen.getByText(/belum dikonfigurasi/i)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(firebase.getFcmToken).not.toHaveBeenCalled();
  });

  it('shows the unsupported state when the browser lacks push', () => {
    for (const [key, value] of Object.entries(FIREBASE_ENV)) vi.stubEnv(key, value);
    vi.stubGlobal('PushManager', undefined);
    render(<PushRegistrationSection />);
    expect(screen.getByText(/tidak mendukung notifikasi push/i)).toBeInTheDocument();
  });

  it('shows how to recover when permission was blocked', () => {
    for (const [key, value] of Object.entries(FIREBASE_ENV)) vi.stubEnv(key, value);
    stubBrowserPush('denied');
    render(<PushRegistrationSection />);
    expect(screen.getByText(/Izin notifikasi diblokir/)).toBeInTheDocument();
  });

  it('registers this device after permission is granted and can turn it off again', async () => {
    const user = userEvent.setup();
    for (const [key, value] of Object.entries(FIREBASE_ENV)) vi.stubEnv(key, value);
    stubBrowserPush('default', 'granted');
    vi.mocked(firebase.getFcmToken).mockResolvedValue('fcm-token-abcdefghijklmnopqrstuvwxyz');
    vi.mocked(api.registerDeviceToken).mockResolvedValue();
    vi.mocked(api.unregisterDeviceToken).mockResolvedValue();
    vi.mocked(firebase.deleteFcmToken).mockResolvedValue();

    render(<PushRegistrationSection />);
    await user.click(screen.getByRole('button', { name: 'Aktifkan push di perangkat ini' }));

    await waitFor(() =>
      expect(api.registerDeviceToken).toHaveBeenCalledWith('fcm-token-abcdefghijklmnopqrstuvwxyz', 'web'),
    );
    expect(await screen.findByRole('button', { name: 'Matikan push di perangkat ini' })).toBeInTheDocument();
    expect(localStorage.getItem('satupagar.push.registered.user-1')).toBe('1');

    await user.click(screen.getByRole('button', { name: 'Matikan push di perangkat ini' }));
    await waitFor(() => expect(api.unregisterDeviceToken).toHaveBeenCalledWith('fcm-token-abcdefghijklmnopqrstuvwxyz'));
    expect(await screen.findByRole('button', { name: 'Aktifkan push di perangkat ini' })).toBeInTheDocument();
    expect(localStorage.getItem('satupagar.push.registered.user-1')).toBeNull();
  });

  it('reports a failure without crashing when the server rejects the token', async () => {
    const user = userEvent.setup();
    for (const [key, value] of Object.entries(FIREBASE_ENV)) vi.stubEnv(key, value);
    stubBrowserPush('default');
    vi.mocked(firebase.getFcmToken).mockResolvedValue('fcm-token-abcdefghijklmnopqrstuvwxyz');
    vi.mocked(api.registerDeviceToken).mockRejectedValue(new Error('rpc failed'));

    render(<PushRegistrationSection />);
    await user.click(screen.getByRole('button', { name: 'Aktifkan push di perangkat ini' }));

    expect(await screen.findByText('Notifikasi push gagal diaktifkan. Coba lagi.')).toBeInTheDocument();
    expect(localStorage.getItem('satupagar.push.registered.user-1')).toBeNull();
  });
});
