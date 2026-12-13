import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithRouter } from '@/test/renderWithRouter';
import { makeAuthState, makeClaims } from '@/test/factories';
import { SignInForm } from './SignInForm';

const signInWithPassword = vi.fn();
const rpc = vi.fn();
const refreshAuthSession = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { signInWithPassword: (...args: unknown[]) => signInWithPassword(...args) },
    rpc: (...args: unknown[]) => rpc(...args),
  },
}));

vi.mock('../session', () => ({
  refreshAuthSession: () => refreshAuthSession(),
}));

async function signIn(redirectTo?: string) {
  const { router } = renderWithRouter(<SignInForm redirectTo={redirectTo} />, {
    path: '/masuk',
    extraRoutes: {
      '/daftar/kode': () => <p>halaman kode</p>,
      '/admin': () => <p>dasbor pengurus</p>,
      '/security': () => <p>mode security</p>,
      '/platform': () => <p>konsol platform</p>,
      '/platform/mfa': () => <p>mfa platform</p>,
    },
  });
  await userEvent.type(await screen.findByLabelText(/Email/), 'orang@example.com');
  await userEvent.type(screen.getByLabelText(/Kata sandi/), 'Password123!');
  await userEvent.click(screen.getByRole('button', { name: 'Masuk' }));
  return router;
}

beforeEach(() => {
  signInWithPassword.mockReset().mockResolvedValue({ error: null });
  rpc.mockReset();
  refreshAuthSession.mockReset();
});

describe('SignInForm after sign-in', () => {
  it('sends a platform admin (no estate) to the console instead of the invite-code page', async () => {
    refreshAuthSession.mockResolvedValue(
      makeAuthState({ claims: makeClaims({ estate_id: null, roles: [] }) }),
    );
    rpc.mockResolvedValue({ data: true, error: null });
    const router = await signIn();
    await waitFor(() => expect(router.state.location.pathname).toBe('/platform'));
    expect(rpc).toHaveBeenCalledWith('is_platform_admin');
  });

  it('sends an account with neither estate nor platform role to /daftar/kode, as before', async () => {
    refreshAuthSession.mockResolvedValue(
      makeAuthState({ claims: makeClaims({ estate_id: null, roles: [] }) }),
    );
    rpc.mockResolvedValue({ data: false, error: null });
    const router = await signIn('/platform');
    await waitFor(() => expect(router.state.location.pathname).toBe('/daftar/kode'));
  });

  it('does not ask about platform status when the account has an estate', async () => {
    refreshAuthSession.mockResolvedValue(makeAuthState());
    const router = await signIn('/tagihan');
    await waitFor(() => expect(router.state.location.pathname).toBe('/tagihan'));
    expect(rpc).not.toHaveBeenCalled();
  });

  it('lands staff without a household in their own workspace, residents on the home page', async () => {
    refreshAuthSession.mockResolvedValue(
      makeAuthState({ claims: makeClaims({ roles: ['super_admin'] }) }),
    );
    expect((await signIn()).state.location.pathname).not.toBe('/masuk');
    await waitFor(() => expect(screen.getByText('dasbor pengurus')).toBeInTheDocument());
  });

  it('keeps an explicit redirect even for staff', async () => {
    refreshAuthSession.mockResolvedValue(
      makeAuthState({ claims: makeClaims({ roles: ['bendahara'] }) }),
    );
    const router = await signIn('/tagihan');
    await waitFor(() => expect(router.state.location.pathname).toBe('/tagihan'));
  });
});
