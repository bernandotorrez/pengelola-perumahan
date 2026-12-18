import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '@/app/i18n';
import { makeClaims } from '@/test/factories';
import { ResidentRegistrationError } from './errors';
import { RegisterResidentPage } from './RegisterResidentPage';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

const registerResident = vi.fn();
const reissueActivation = vi.fn();
const listPendingActivations = vi.fn();

vi.mock('./api', () => ({
  registerResident: (...args: unknown[]) => registerResident(...args),
  reissueActivation: (...args: unknown[]) => reissueActivation(...args),
  listPendingActivations: () => listPendingActivations(),
}));
vi.mock('@/features/structure/api', () => ({
  listUnits: () =>
    Promise.resolve([
      { id: 'unit-a1', label: 'A-01', rt_id: 'rt-1' },
      { id: 'unit-b2', label: 'B-02', rt_id: 'rt-2' },
    ]),
}));
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: makeClaims({ roles: ['ketua_rt'], rt_scopes: ['rt-1'] }) }),
}));
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a>,
}));

const token = 'B'.repeat(43);

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <RegisterResidentPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  registerResident.mockReset();
  reissueActivation.mockReset();
  listPendingActivations.mockReset().mockResolvedValue([]);
});

describe('RegisterResidentPage', () => {
  it('validates the form before calling the server', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /Daftarkan dan buat tautan/ }));
    expect(await screen.findByText('Pilih rumah.')).toBeInTheDocument();
    expect(screen.getByText('Isi nama minimal 2 huruf.')).toBeInTheDocument();
    expect(screen.getByText('Isi email yang valid.')).toBeInTheDocument();
    expect(screen.getByText(/nomor WhatsApp yang valid/)).toBeInTheDocument();
    expect(registerResident).not.toHaveBeenCalled();
  });

  it('registers a resident with a normalised phone and offers the WhatsApp link, only for the RT own houses', async () => {
    registerResident.mockResolvedValue({ userId: 'u1', token, expiresAt: '2027-01-16T03:00:00.000Z' });
    renderPage();

    await userEvent.click(await screen.findByRole('combobox', { name: /Rumah/ }));
    expect(screen.queryByRole('option', { name: 'B-02' })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('option', { name: 'A-01' }));
    await userEvent.type(screen.getByLabelText(/Nama kepala keluarga/), 'Budi Santoso');
    await userEvent.type(screen.getByLabelText(/^Email/), 'budi@example.com');
    await userEvent.type(screen.getByLabelText(/Nomor WhatsApp/), '081234567890');
    await userEvent.click(screen.getByRole('button', { name: /Daftarkan dan buat tautan/ }));

    await waitFor(() => expect(registerResident).toHaveBeenCalledTimes(1));
    expect(registerResident).toHaveBeenCalledWith({
      unitId: 'unit-a1',
      email: 'budi@example.com',
      fullName: 'Budi Santoso',
      phone: '6281234567890',
      occupancy: 'owner',
    });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Tautan atur kata sandi')).toHaveValue(
      `${window.location.origin}/aktivasi#t=${token}`,
    );
    expect(within(dialog).getByRole('button', { name: /Kirim lewat WhatsApp/ })).toBeInTheDocument();
  });

  it('shows a readable message when the server refuses', async () => {
    registerResident.mockRejectedValue(new ResidentRegistrationError('resident.email_exists'));
    renderPage();
    await userEvent.click(await screen.findByRole('combobox', { name: /Rumah/ }));
    await userEvent.click(await screen.findByRole('option', { name: 'A-01' }));
    await userEvent.type(screen.getByLabelText(/Nama kepala keluarga/), 'Budi Santoso');
    await userEvent.type(screen.getByLabelText(/^Email/), 'budi@example.com');
    await userEvent.type(screen.getByLabelText(/Nomor WhatsApp/), '081234567890');
    await userEvent.click(screen.getByRole('button', { name: /Daftarkan dan buat tautan/ }));
    expect(await screen.findByText(/Email ini sudah punya akun/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('lists residents awaiting activation and re-issues a link', async () => {
    listPendingActivations.mockResolvedValue([
      { userId: 'u9', fullName: 'Ani Lestari', phone: '6281200000000', unitLabel: 'A-01', expiresAt: '2027-01-16T03:00:00.000Z', expired: true },
    ]);
    reissueActivation.mockResolvedValue({ userId: 'u9', token, expiresAt: '2027-01-19T03:00:00.000Z' });
    renderPage();

    expect(await screen.findByText(/Ani Lestari/)).toBeInTheDocument();
    expect(screen.getByText('Tautan kedaluwarsa')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Buat ulang tautan/ }));
    await waitFor(() => expect(reissueActivation).toHaveBeenCalledWith('u9'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
