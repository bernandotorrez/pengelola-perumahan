import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignInForm } from '@/features/auth/components/SignInForm';
import type { TurnstileApi, TurnstileRenderOptions } from '@/lib/turnstile';
import { makeAuthState, makeClaims } from '@/test/factories';
import { renderWithRouter } from '@/test/renderWithRouter';

const signInWithPassword = vi.fn();
const refreshAuthSession = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { signInWithPassword: (...args: unknown[]) => signInWithPassword(...args) },
    rpc: vi.fn(),
  },
}));

vi.mock('@/features/auth/session', () => ({
  refreshAuthSession: () => refreshAuthSession(),
}));

let widgetOptions: TurnstileRenderOptions | null = null;
const render = vi.fn((_container: HTMLElement, options: TurnstileRenderOptions) => {
  widgetOptions = options;
  return 'widget-1';
});
const reset = vi.fn();
const remove = vi.fn();

function installTurnstile() {
  const api: TurnstileApi = { render, reset, remove };
  window.turnstile = api;
}

async function openSignIn() {
  renderWithRouter(<SignInForm />, {
    path: '/masuk',
    extraRoutes: { '/admin': () => <p>dasbor pengurus</p> },
  });
  await userEvent.type(await screen.findByLabelText(/Email/), 'orang@example.com');
  await userEvent.type(screen.getByLabelText(/Kata sandi/), 'Password123!');
}

beforeEach(() => {
  widgetOptions = null;
  render.mockClear();
  reset.mockClear();
  remove.mockClear();
  signInWithPassword.mockReset().mockResolvedValue({ error: null });
  refreshAuthSession
    .mockReset()
    .mockResolvedValue(makeAuthState({ claims: makeClaims({ roles: ['super_admin'] }) }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  delete window.turnstile;
});

describe('Turnstile on the sign-in form', () => {
  it('renders no widget and sends no token when no site key is configured', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '');
    installTurnstile();
    await openSignIn();
    expect(screen.queryByTestId('turnstile-container')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    await waitFor(() => expect(signInWithPassword).toHaveBeenCalled());
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: 'orang@example.com',
      password: 'Password123!',
      options: {},
    });
    expect(render).not.toHaveBeenCalled();
  });

  it('renders the widget with the site key and blocks submit until a token arrives', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-key-123');
    installTurnstile();
    await openSignIn();
    await waitFor(() => expect(render).toHaveBeenCalled());
    expect(widgetOptions?.sitekey).toBe('site-key-123');
    expect(widgetOptions?.language).toBe('id');

    await userEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(
      await screen.findByText('Selesaikan pemeriksaan keamanan terlebih dahulu.'),
    ).toBeVisible();
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it('passes the token to Supabase once the check succeeds', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-key-123');
    installTurnstile();
    await openSignIn();
    await waitFor(() => expect(widgetOptions).not.toBeNull());
    act(() => widgetOptions?.callback('token-abc'));

    await userEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    await waitFor(() => expect(signInWithPassword).toHaveBeenCalled());
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: 'orang@example.com',
      password: 'Password123!',
      options: { captchaToken: 'token-abc' },
    });
  });

  it('asks for a fresh check after Supabase rejects the token', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'site-key-123');
    installTurnstile();
    signInWithPassword.mockResolvedValue({ error: { code: 'captcha_failed', message: 'captcha' } });
    await openSignIn();
    await waitFor(() => expect(widgetOptions).not.toBeNull());
    act(() => widgetOptions?.callback('token-abc'));

    await userEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(await screen.findByText('Pemeriksaan keamanan tidak lolos. Coba lagi.')).toBeVisible();
    expect(reset).toHaveBeenCalledWith('widget-1');

    // The old token is cleared, so another submit is blocked until the widget issues a new one.
    signInWithPassword.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(signInWithPassword).not.toHaveBeenCalled();
  });
});
