import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from './api';
import * as securityApi from './securityApi';
import { SecurityReportPage } from './SecurityReportPage';

let claims: { estate_id: string; roles: string[]; aal: string; claims_version: number } = {
  estate_id: 'est-1',
  roles: ['security'],
  aal: 'aal1',
  claims_version: 1,
};

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims, session: { user: { id: 'guard-1' } } }),
}));

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return { ...actual, Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a> };
});

vi.mock('@/features/facilities/api', () => ({
  listFacilities: vi.fn(async () => [
    { id: 'fac-1', name: 'Pos Jaga', is_active: true },
    { id: 'fac-2', name: 'Gudang Lama', is_active: false },
  ]),
}));

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  createTicket: vi.fn(async () => 'ticket-new'),
}));

vi.mock('./securityApi', () => ({
  listMyTickets: vi.fn(async () => [
    {
      id: 'tk-1',
      title: 'Lampu pos mati',
      description: 'Mati sejak semalam',
      status: 'scheduled',
      priority: 'high',
      facilities: { name: 'Pos Jaga' },
      vendors: null,
      before_photo_paths: [],
      created_at: '2026-12-10T03:00:00+00:00',
    },
  ]),
  listTicketTimelines: vi.fn(async () => [
    { id: 'ev-1', ticket_id: 'tk-1', from_status: null, to_status: 'open', note: null, created_at: '2026-12-10T03:00:00+00:00' },
    { id: 'ev-2', ticket_id: 'tk-1', from_status: 'open', to_status: 'scheduled', note: null, created_at: '2026-12-11T03:00:00+00:00' },
  ]),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SecurityReportPage />
    </QueryClientProvider>,
  );
}

describe('SecurityReportPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    claims = { estate_id: 'est-1', roles: ['security'], aal: 'aal1', claims_version: 1 };
  });

  it('lists the guard own tickets with status badges and timeline', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Lampu pos mati' })).toBeInTheDocument();
    expect(securityApi.listMyTickets).toHaveBeenCalledWith('est-1', 'guard-1');
    expect(await screen.findByText('Riwayat status')).toBeInTheDocument();
    expect(screen.getAllByText('Dijadwalkan').length).toBeGreaterThan(0);
  });

  it('offers only active facilities and validates the title', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByRole('option', { name: 'Pos Jaga' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Gudang Lama' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/Judul/), 'ab');
    await user.click(screen.getByRole('button', { name: 'Kirim laporan' }));
    expect(await screen.findByText('Judul minimal 3 karakter.')).toBeInTheDocument();
    expect(api.createTicket).not.toHaveBeenCalled();
  });

  it('creates a ticket without assignment, vendor or budget', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('option', { name: 'Pos Jaga' });
    await user.type(screen.getByLabelText(/Judul/), 'Pagar belakang roboh');
    await user.selectOptions(screen.getByLabelText(/Fasilitas/), 'fac-1');
    await user.selectOptions(screen.getByLabelText(/Prioritas/), 'urgent');
    await user.click(screen.getByRole('button', { name: 'Kirim laporan' }));
    await waitFor(() => expect(api.createTicket).toHaveBeenCalledTimes(1));
    expect(api.createTicket).toHaveBeenCalledWith(
      'est-1',
      expect.objectContaining({
        title: 'Pagar belakang roboh',
        priority: 'urgent',
        facility_id: 'fac-1',
        assignee_id: null,
        vendor_id: null,
        cost_estimate: null,
      }),
      [],
    );
  });

  it('asks a coordinator without MFA to verify first', async () => {
    claims = { estate_id: 'est-1', roles: ['koordinator_security'], aal: 'aal1', claims_version: 1 };
    renderPage();
    expect(await screen.findByText(/verifikasi dua langkah/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kirim laporan' })).not.toBeInTheDocument();
  });
});
