import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Report } from '@/features/reports/api';
import { ReportTicketActions } from './ReportTicketActions';
import * as api from './api';

const navigate = vi.hoisted(() => vi.fn());
vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return {
    ...actual,
    Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
    useNavigate: () => navigate,
  };
});
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    claims: { estate_id: 'est-1', roles: ['sekretaris'], aal: 'aal2', claims_version: 1 },
    session: { user: { id: 'user-1' } },
  }),
}));
vi.mock('@/features/reports/ManageReportActions', () => ({
  ManageReportActions: ({ statusLocked }: { statusLocked?: boolean }) => (
    <div data-testid="manage" data-locked={String(Boolean(statusLocked))} />
  ),
}));
const link = vi.hoisted(() => ({ value: null as null | { ticket_id: string; title: string; status: string } }));
vi.mock('./api', () => ({
  getReportTicket: vi.fn(async () => link.value),
  convertReportToTicket: vi.fn(async () => 't-new'),
}));
vi.mock('@/features/facilities/api', () => ({
  listFacilities: vi.fn(async () => [{ id: 'f-1', name: 'Lampu Jalan Blok C', is_active: true }]),
}));
vi.mock('@/features/vendors/api', () => ({ listVendors: vi.fn(async () => []) }));
vi.mock('./useTicketOptions', async () => ({
  useTicketOptions: () => ({
    facilities: [{ id: 'f-1', name: 'Lampu Jalan Blok C' }],
    vendors: [],
    assignees: [],
    assigneeNames: new Map(),
    pending: false,
    error: null,
  }),
}));

const report = { id: 'r-1', status: 'new', can_manage: true, title: 'Lampu mati' } as Report;

function renderActions() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ReportTicketActions report={report} estateId="est-1" />
    </QueryClientProvider>,
  );
}

describe('ReportTicketActions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    link.value = null;
  });

  it('converts an unlinked report into a ticket with the chosen priority and facility', async () => {
    const user = userEvent.setup();
    renderActions();
    expect(await screen.findByTestId('manage')).toHaveAttribute('data-locked', 'false');
    await user.selectOptions(screen.getByLabelText(/Prioritas/), 'urgent');
    await user.selectOptions(screen.getByLabelText(/Fasilitas/), 'f-1');
    await user.click(screen.getByRole('button', { name: 'Jadikan tiket perawatan' }));
    expect(api.convertReportToTicket).toHaveBeenCalledWith('r-1', 'urgent', 'f-1');
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: '/admin/maintenance/$id', params: { id: 't-new' } }));
  });

  it('shows the linked ticket and locks the manual status form', async () => {
    link.value = { ticket_id: 't-9', title: 'Perbaikan lampu', status: 'in_progress' };
    renderActions();
    expect(await screen.findByRole('link', { name: 'Perbaikan lampu' })).toHaveAttribute('href', '/admin/maintenance/$id');
    expect(screen.getByTestId('manage')).toHaveAttribute('data-locked', 'true');
    expect(screen.getByText('Dikerjakan')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Jadikan tiket perawatan' })).not.toBeInTheDocument();
  });
});
