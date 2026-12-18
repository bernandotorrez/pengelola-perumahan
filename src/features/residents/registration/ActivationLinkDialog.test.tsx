import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@/app/i18n';
import { ActivationLinkDialog } from './ActivationLinkDialog';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

const token = 'A'.repeat(43);
const share = {
  fullName: 'Budi Santoso',
  phone: '6281234567890',
  token,
  expiresAt: '2027-01-16T03:00:00.000Z',
};

afterEach(() => vi.restoreAllMocks());

describe('ActivationLinkDialog', () => {
  it('shows the one-time link and opens WhatsApp with a ready-to-send Indonesian message', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<ActivationLinkDialog share={share} onClose={vi.fn()} />);

    const link = `${window.location.origin}/aktivasi#t=${token}`;
    expect(screen.getByLabelText('Tautan atur kata sandi')).toHaveValue(link);
    expect(screen.getByText(/hanya bisa dipakai satu kali/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Kirim lewat WhatsApp/ }));
    expect(open).toHaveBeenCalledTimes(1);
    const [rawUrl, target, features] = open.mock.calls[0] as [string, string, string];
    const url = new URL(rawUrl);
    expect(url.origin + url.pathname).toBe('https://wa.me/6281234567890');
    const text = url.searchParams.get('text') ?? '';
    expect(text).toContain('Halo Budi Santoso');
    expect(text).toContain('sudah didaftarkan oleh pengurus');
    expect(text).toContain(link);
    expect(target).toBe('_blank');
    expect(features).toBe('noopener,noreferrer');
  });

  it('hides the WhatsApp button when the resident has no number', () => {
    render(<ActivationLinkDialog share={{ ...share, phone: null }} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Kirim lewat WhatsApp/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Salin tautan/ })).toBeInTheDocument();
  });

  it('renders nothing without a link', () => {
    render(<ActivationLinkDialog share={null} onClose={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
