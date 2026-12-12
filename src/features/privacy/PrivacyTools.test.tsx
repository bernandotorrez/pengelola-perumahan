import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/lib/errors';
import { renderWithRouter } from '@/test/renderWithRouter';
import * as api from './api';
import { PrivacyTools } from './PrivacyTools';

const signOut = vi.fn(() => Promise.resolve());

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ session: { user: { id: 'user-1' } }, signOut }),
}));

function renderTools() {
  return renderWithRouter(<PrivacyTools />, {
    path: '/akun',
    extraRoutes: { '/masuk': () => <p>Halaman masuk</p> },
  });
}

describe('PrivacyTools', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    signOut.mockClear();
  });

  it('downloads the exported data as a JSON file', async () => {
    const user = userEvent.setup();
    const exported = { format_version: 1, profile: { full_name: 'Bu Sari' } };
    vi.spyOn(api, 'requestMyDataExport').mockResolvedValue(exported);
    const save = vi.spyOn(api, 'saveJsonDownload').mockImplementation(() => undefined);

    renderTools();
    await user.click(await screen.findByRole('button', { name: 'Unduh data saya' }));

    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith(exported, expect.stringMatching(/^data-saya-satupagar-\d{4}-\d{2}-\d{2}\.json$/));
  });

  it('downloads the personal data as a PDF built in the browser', async () => {
    const user = userEvent.setup();
    const blob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    const build = vi.spyOn(api, 'buildMyDataPdf').mockResolvedValue(blob);
    const save = vi.spyOn(api, 'saveBlobDownload').mockImplementation(() => undefined);
    const saveJson = vi.spyOn(api, 'saveJsonDownload').mockImplementation(() => undefined);

    renderTools();
    await user.click(await screen.findByRole('button', { name: 'Unduh PDF' }));

    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(build).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(blob, expect.stringMatching(/^data-saya-satupagar-\d{4}-\d{2}-\d{2}\.pdf$/));
    expect(saveJson).not.toHaveBeenCalled();
  });

  it('explains the hourly limit when the export is rate limited', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'requestMyDataExport').mockRejectedValue(
      new AppError('EXPORT_FAILED', 'privacy_tools.export_rate_limited'),
    );

    renderTools();
    await user.click(await screen.findByRole('button', { name: 'Unduh data saya' }));

    expect(await screen.findByText(/sudah mengunduh data 5 kali dalam satu jam/)).toBeInTheDocument();
  });

  it('shows the generic error when the PDF fails for another reason', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'buildMyDataPdf').mockRejectedValue(new Error('render failed'));
    const save = vi.spyOn(api, 'saveBlobDownload').mockImplementation(() => undefined);

    renderTools();
    await user.click(await screen.findByRole('button', { name: 'Unduh PDF' }));

    expect(await screen.findByText('Data gagal diunduh. Coba lagi.')).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it('shows an error when the export fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'requestMyDataExport').mockRejectedValue(new AppError('EXPORT_FAILED', 'privacy_tools.export_failed'));
    const save = vi.spyOn(api, 'saveJsonDownload').mockImplementation(() => undefined);

    renderTools();
    await user.click(await screen.findByRole('button', { name: 'Unduh data saya' }));

    expect(await screen.findByText('Data gagal diunduh. Coba lagi.')).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it('explains the consequences and requires a password before deleting', async () => {
    const user = userEvent.setup();
    const remove = vi.spyOn(api, 'deleteMyAccount').mockResolvedValue();

    renderTools();
    await user.click(await screen.findByRole('button', { name: 'Hapus akun saya' }));

    const dialog = await screen.findByRole('dialog', { name: 'Hapus akun secara permanen?' });
    expect(dialog).toHaveTextContent('Riwayat keuangan rumah');
    expect(dialog).toHaveTextContent('tidak dapat dibatalkan');

    await user.click(screen.getByRole('button', { name: 'Ya, hapus akun saya' }));
    expect(await screen.findByText('Kata sandi wajib diisi.')).toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();
  });

  it('shows the wrong password message and keeps the dialog open', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'deleteMyAccount').mockRejectedValue(new AppError('DELETE_FAILED', 'privacy_tools.wrong_password'));

    renderTools();
    await user.click(await screen.findByRole('button', { name: 'Hapus akun saya' }));
    await user.type(await screen.findByLabelText(/Kata sandi Anda/), 'salah-banget');
    await user.click(screen.getByRole('button', { name: 'Ya, hapus akun saya' }));

    expect(await screen.findByText('Kata sandi salah.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('maps the last super_admin and MFA failures', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'deleteMyAccount').mockRejectedValue(new AppError('DELETE_FAILED', 'roles.last_super_admin'));

    renderTools();
    await user.click(await screen.findByRole('button', { name: 'Hapus akun saya' }));
    await user.type(await screen.findByLabelText(/Kata sandi Anda/), 'Password123!');
    await user.click(screen.getByRole('button', { name: 'Ya, hapus akun saya' }));

    expect(await screen.findByText(/Admin Sistem terakhir/)).toBeInTheDocument();
    expect(api.deleteErrorMessageKey(new AppError('X', 'auth.mfa_required'))).toBe('privacy_tools.mfa_required');
    expect(api.deleteErrorMessageKey(new Error('boom'))).toBe('privacy_tools.delete_failed');
  });

  it('deletes the account, signs out and returns to the login page', async () => {
    const user = userEvent.setup();
    const remove = vi.spyOn(api, 'deleteMyAccount').mockResolvedValue();

    renderTools();
    await user.click(await screen.findByRole('button', { name: 'Hapus akun saya' }));
    await user.type(await screen.findByLabelText(/Kata sandi Anda/), 'Password123!');
    await user.click(screen.getByRole('button', { name: 'Ya, hapus akun saya' }));

    await waitFor(() => expect(remove).toHaveBeenCalledWith('Password123!'));
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Halaman masuk')).toBeInTheDocument();
  });
});
