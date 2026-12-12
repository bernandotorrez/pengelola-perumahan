import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TicketDetailPage } from './TicketDetailPage';
import * as api from './api';

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return {
    ...actual,
    Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
    useNavigate: () => vi.fn(),
  };
});

const state = vi.hoisted(() => ({
  claims: { estate_id: 'est-1', roles: ['sekretaris'], aal: 'aal2', claims_version: 1 } as Record<string, unknown>,
  ticket: {} as Record<string, unknown>,
  expenses: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: state.claims, session: { user: { id: 'user-1' } } }),
}));

vi.mock('./api', () => ({
  getTicket: vi.fn(async () => state.ticket),
  listTicketEvents: vi.fn(async () => [
    { id: 'e-1', from_status: null, to_status: 'open', note: null, actor_id: 'user-9', created_at: '2026-12-10T01:00:00Z' },
  ]),
  getTicketReport: vi.fn(async () => null),
  listAssignees: vi.fn(async () => [{ user_id: 'user-9', full_name: 'Bu Ani' }]),
  listTicketExpenses: vi.fn(async () => state.expenses),
  recordTicketExpense: vi.fn(async () => 'tx-1'),
  changeTicketStatus: vi.fn(async () => undefined),
  updateTicket: vi.fn(async () => undefined),
}));
vi.mock('@/features/facilities/api', () => ({ listFacilities: vi.fn(async () => []) }));
vi.mock('@/features/vendors/api', () => ({
  listVendors: vi.fn(async () => []),
  listVendorRatings: vi.fn(async () => []),
  rateVendor: vi.fn(async () => undefined),
}));
vi.mock('@/features/finance/api', () => ({
  listCashAccounts: vi.fn(async () => [{ id: 'acc-1', name: 'BCA Perumahan', is_active: true }]),
  listCashCategories: vi.fn(async () => [
    { id: 'cat-1', code: 'cleaning', name: 'Kebersihan', direction: 'out', is_active: true },
    { id: 'cat-2', code: 'maintenance', name: 'Perbaikan & Perawatan', direction: 'out', is_active: true },
    { id: 'cat-3', code: 'ipl', name: 'IPL', direction: 'in', is_active: true },
  ]),
}));

function ticket(patch: Record<string, unknown>) {
  return {
    id: 't-1', estate_id: 'est-1', title: 'Pompa air bocor', description: 'Bocor di sambungan', priority: 'high',
    status: 'open', assignee_id: null, vendor_id: 'v-1', facility_id: 'f-1', scheduled_at: null, started_at: null,
    completed_at: null, cost_estimate: 900000, actual_cost: null, before_photo_paths: [], after_photo_paths: [],
    completion_note: null, facilities: { name: 'Pompa Utama' }, vendors: { name: 'CV Teknik Air' },
    ...patch,
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <TicketDetailPage id="t-1" />
    </QueryClientProvider>,
  );
}

describe('TicketDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.claims = { estate_id: 'est-1', roles: ['sekretaris'], aal: 'aal2', claims_version: 1 };
    state.expenses = [];
    state.ticket = ticket({});
  });

  it('shows ticket facts and the status timeline', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Pompa air bocor', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Pompa Utama')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'CV Teknik Air' })).toHaveAttribute('href', '/admin/vendor/$id');
    expect(await screen.findByText(/Bu Ani/)).toBeInTheDocument();
  });

  it('requires a note before cancelling and then submits the transition', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Langkah berikutnya');
    await user.selectOptions(screen.getByLabelText(/Langkah berikutnya/), 'cancelled');
    await user.click(screen.getByRole('button', { name: 'Batalkan tiket' }));
    expect(screen.getByText('Catatan wajib diisi.')).toBeInTheDocument();
    expect(api.changeTicketStatus).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/Alasan pembatalan/), 'Sudah diperbaiki warga');
    await user.click(screen.getByRole('button', { name: 'Batalkan tiket' }));
    expect(api.changeTicketStatus).toHaveBeenCalledWith(
      'est-1',
      expect.objectContaining({ id: 't-1' }),
      expect.objectContaining({ status: 'cancelled', note: 'Sudah diperbaiki warga' }),
    );
  });

  it('asks for a date when scheduling', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Langkah berikutnya');
    await user.click(screen.getByRole('button', { name: 'Jadwalkan' }));
    expect(screen.getByText('Tentukan tanggal dan jam pengerjaan.')).toBeInTheDocument();
    expect(api.changeTicketStatus).not.toHaveBeenCalled();
  });

  it('offers the finished ticket cost to the treasurer as a prefilled cash expense', async () => {
    state.claims = { estate_id: 'est-1', roles: ['bendahara'], aal: 'aal2', claims_version: 1 };
    state.ticket = ticket({ status: 'done', actual_cost: 750000, completed_at: '2026-12-11T05:00:00Z' });
    const user = userEvent.setup();
    renderPage();
    const button = await screen.findByRole('button', { name: 'Catat sebagai pengeluaran kas' });
    // The maintenance category is preselected, so nothing has to be chosen.
    await vi.waitFor(() => expect(screen.getByLabelText(/Kategori/)).toHaveValue('cat-2'));
    await user.click(button);
    expect(api.recordTicketExpense).toHaveBeenCalledWith('t-1', 'acc-1', 'cat-2');
    expect(screen.queryByRole('option', { name: 'IPL' })).not.toBeInTheDocument();
  });

  it('does not offer the expense twice and never to a non-treasurer', async () => {
    state.ticket = ticket({ status: 'done', actual_cost: 750000 });
    state.expenses = [{ id: 'tx-1', amount: 750000, status: 'pending_approval', trx_date: '2026-12-12' }];
    state.claims = { estate_id: 'est-1', roles: ['bendahara'], aal: 'aal2', claims_version: 1 };
    renderPage();
    expect(await screen.findByText('Menunggu persetujuan')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Catat sebagai pengeluaran kas' })).not.toBeInTheDocument();
  });

  it('keeps the expense form away from the secretary', async () => {
    state.ticket = ticket({ status: 'done', actual_cost: 750000 });
    renderPage();
    expect(await screen.findByText('Bendahara dapat mencatat biaya ini sebagai pengeluaran kas.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Catat sebagai pengeluaran kas' })).not.toBeInTheDocument();
  });

  it('lets only managers or the assignee drive a ticket', async () => {
    state.claims = { estate_id: 'est-1', roles: ['ketua_rt'], aal: 'aal2', claims_version: 1 };
    renderPage();
    await screen.findByText('Pompa air bocor', { selector: 'h1' });
    expect(screen.queryByText('Langkah berikutnya')).not.toBeInTheDocument();
  });
});
