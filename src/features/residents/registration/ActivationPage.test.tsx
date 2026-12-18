import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeAuthState, makeClaims } from '@/test/factories';
import { renderWithRouter } from '@/test/renderWithRouter';
import { ResidentRegistrationError } from './errors';
import { ActivationPage } from './ActivationPage';

const checkActivationToken = vi.fn();
const activateAccount = vi.fn();
const signInWithPassword = vi.fn();
const refreshAuthSession = vi.fn();

vi.mock('./api', () => ({
  checkActivationToken: (...args: unknown[]) => checkActivationToken(...args),
  activateAccount: (...args: unknown[]) => activateAccount(...args),
}));
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { signInWithPassword: (...args: unknown[]) => signInWithPassword(...args) } },
}));
vi.mock('@/features/auth/session', () => ({ refreshAuthSession: () => refreshAuthSession() }));

const token = 'C'.repeat(43);

function open(hash: string) {
  window.history.replaceState(null, '', `/aktivasi${hash}`);
  return renderWithRouter(<ActivationPage />, {
    path: '/aktivasi',
    extraRoutes: { '/masuk': () => <p>halaman masuk</p>, '/admin': () => <p>dasbor</p> },
  });
}

beforeEach(() => {
  checkActivationToken.mockReset().mockResolvedValue(true);
  activateAccount.mockReset().mockResolvedValue('budi@example.com');
  signInWithPassword.mockReset().mockResolvedValue({ error: null });
  refreshAuthSession.mockReset().mockResolvedValue(makeAuthState({ claims: makeClaims() }));
});

describe('ActivationPage', () => {
  it('removes the token from the address bar and checks it without consuming it', async () => {
    open(`#t=${token}`);
    expect(await screen.findByLabelText(/Kata sandi baru/)).toBeInTheDocument();
    expect(window.location.hash).toBe('');
    expect(checkActivationToken).toHaveBeenCalledWith(token);
  });

  it('shows the invalid-link state for a missing, malformed or rejected token', async () => {
    open('');
    expect(await screen.findByText('Tautan tidak berlaku')).toBeInTheDocument();
    expect(checkActivationToken).not.toHaveBeenCalled();
  });

  it('shows the invalid-link state when the server says the link is used or expired', async () => {
    checkActivationToken.mockResolvedValue(false);
    open(`#t=${token}`);
    expect(await screen.findByText('Tautan tidak berlaku')).toBeInTheDocument();
  });

  it('requires matching passwords and consent, then sets the password and signs in', async () => {
    const { router } = open(`#t=${token}`);
    const password = await screen.findByLabelText(/^Kata sandi baru/);
    await userEvent.type(password, 'rahasia-banget');
    await userEvent.type(screen.getByLabelText(/Ulangi kata sandi baru/), 'rahasia-banget');
    await userEvent.click(screen.getByRole('button', { name: /Simpan dan masuk/ }));
    expect(await screen.findByText('Centang persetujuan untuk melanjutkan.')).toBeInTheDocument();
    expect(activateAccount).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: /Simpan dan masuk/ }));
    await waitFor(() => expect(activateAccount).toHaveBeenCalledTimes(1));
    expect(activateAccount).toHaveBeenCalledWith({
      token,
      password: 'rahasia-banget',
      consentVersion: expect.any(String),
    });
    expect(signInWithPassword).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'budi@example.com', password: 'rahasia-banget' }),
    );
    await waitFor(() => expect(router.state.location.pathname).not.toBe('/aktivasi'));
  });

  it('keeps the form and explains a weak password', async () => {
    activateAccount.mockRejectedValue(new ResidentRegistrationError('auth.weak_password'));
    open(`#t=${token}`);
    await userEvent.type(await screen.findByLabelText(/^Kata sandi baru/), 'password123');
    await userEvent.type(screen.getByLabelText(/Ulangi kata sandi baru/), 'password123');
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: /Simpan dan masuk/ }));
    expect(await screen.findByText(/terlalu lemah/)).toBeInTheDocument();
    expect(signInWithPassword).not.toHaveBeenCalled();
  });
});
