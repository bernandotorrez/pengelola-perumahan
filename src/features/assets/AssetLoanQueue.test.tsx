import '@/app/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AssetLoanQueue } from './AssetLoanQueue';
import * as api from './api';
import * as loanApi from './loan-api';

vi.mock('@tanstack/react-router', () => ({ Link: ({ children }: { children: React.ReactNode }) => <a href="#x">{children}</a> }));
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    session: { user: { id: 'u-admin' } },
    claims: { estate_id: 'est-1', roles: ['sekretaris'], aal: 'aal2', claims_version: 1 },
  }),
}));
vi.mock('./AssetPresentation', () => ({ AssetPhotos: () => null }));
vi.mock('./api', async (importOriginal) => ({ ...(await importOriginal<typeof import('./api')>()), listAssets: vi.fn() }));
vi.mock('./loan-api', () => ({
  listAssetLoans: vi.fn(),
  listAssignedLoans: vi.fn(),
  listLoanDisplayNames: vi.fn(async () => [{ user_id: 'u-b', full_name: 'Sari' }]),
  listRentalBills: vi.fn(async () => []),
  loadAssetTimezone: vi.fn(async () => 'Asia/Jakarta'),
  getLoanApprovals: vi.fn(),
  updateLoan: vi.fn(),
}));

const loan = {
  id: 'l-1', estate_id: 'est-1', asset_id: 'a-1', borrower_id: 'u-b', quantity: 1, status: 'requested',
  start_at: '2037-01-10T01:00:00Z', end_at: '2037-01-11T01:00:00Z', purpose: 'Acara', approval_level: 0,
  handover_photo_paths: [], return_photo_paths: [], rejection_reason: null, notes: null, handover_at: null,
  returned_at: null, handover_condition: null, return_condition: null,
};

function renderQueue() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AssetLoanQueue mode="admin" />
    </QueryClientProvider>,
  );
}

describe('AssetLoanQueue approval progress', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listAssets).mockResolvedValue([{ id: 'a-1', estate_id: 'est-1', name: 'Tenda', pic_user_id: null, photo_paths: [] }] as never);
    vi.mocked(loanApi.listAssetLoans).mockResolvedValue([loan] as never);
  });

  it('without a matrix the managers see Setujui and Tolak as before', async () => {
    vi.mocked(loanApi.getLoanApprovals).mockResolvedValue([]);
    renderQueue();
    expect(await screen.findByRole('button', { name: 'Setujui pinjaman' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tolak pinjaman' })).toBeInTheDocument();
    expect(screen.queryByText(/Menunggu persetujuan tingkat/)).not.toBeInTheDocument();
  });

  it('shows who is next, and no buttons, to someone who already took their level', async () => {
    vi.mocked(loanApi.getLoanApprovals).mockResolvedValue([
      { loan_id: 'l-1', level_done: 1, next_approvers: [{ ref: 'sekretaris', name: 'Sekretaris' }], can_decide: false, approved_by_me: true },
    ]);
    renderQueue();
    expect(await screen.findByText(/Menunggu persetujuan tingkat 2: Sekretaris/)).toBeInTheDocument();
    expect(screen.getByText(/Anda sudah menyetujui tingkat sebelumnya/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Setujui pinjaman' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tolak pinjaman' })).not.toBeInTheDocument();
  });

  it('offers the buttons to the approver of the next level and names every approver of it', async () => {
    vi.mocked(loanApi.getLoanApprovals).mockResolvedValue([
      {
        loan_id: 'l-1', level_done: 0,
        next_approvers: [{ ref: 'sekretaris', name: 'Sekretaris' }, { ref: 'custom:w', name: 'Wakil Sekretaris' }],
        can_decide: true, approved_by_me: false,
      },
    ]);
    renderQueue();
    expect(await screen.findByText(/tingkat 1: Sekretaris atau Wakil Sekretaris/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Setujui pinjaman' })).toBeInTheDocument();
  });

  it('holds the buttons back until the matrix state is known', async () => {
    vi.mocked(loanApi.getLoanApprovals).mockReturnValue(new Promise(() => undefined));
    renderQueue();
    expect(await screen.findByText('Tenda')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Setujui pinjaman' })).not.toBeInTheDocument();
  });
});
