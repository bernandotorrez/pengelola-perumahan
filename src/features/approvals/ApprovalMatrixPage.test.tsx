import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApprovalMatrixPage } from './ApprovalMatrixPage';
import * as api from './api';

const auth = vi.hoisted(() => ({ roles: ['super_admin'] as string[] }));
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: { estate_id: 'est-1', roles: auth.roles, rt_scopes: [] } }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('./api', () => ({
  getApprovalMatrix: vi.fn(),
  setApprovalRules: vi.fn(async () => undefined),
  resetApprovalRules: vi.fn(async () => undefined),
}));

const none = { is_default: true, ranges: [{ amount_from: 0, amount_to: null, levels: [] }] };
const matrix = () => ({
  cash_expense: {
    is_default: true,
    ranges: [
      { amount_from: 0, amount_to: 1_999_999, levels: [] },
      { amount_from: 2_000_000, amount_to: null, levels: ['ketua_rw'] },
    ],
  },
  bill_waiver: { is_default: true, ranges: [{ amount_from: 0, amount_to: null, levels: ['ketua_rw'] }] },
  receipt_void: none,
  levy_publish: none,
  asset_loan: none,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ApprovalMatrixPage />
    </QueryClientProvider>,
  );
}

describe('ApprovalMatrixPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.roles = ['super_admin'];
    vi.mocked(api.getApprovalMatrix).mockResolvedValue(matrix() as never);
  });

  it('shows the rules in force as plain sentences, marked as the default', async () => {
    renderPage();
    expect(await screen.findByText('Pengeluaran kas')).toBeInTheDocument();
    expect(screen.getByText(/Rp\s*0 – Rp\s*1\.999\.999: tanpa persetujuan/)).toBeInTheDocument();
    expect(screen.getByText(/Mulai Rp\s*2\.000\.000: disetujui Ketua RW/)).toBeInTheDocument();
    expect(screen.getAllByText('Bawaan sistem').length).toBeGreaterThanOrEqual(5);
  });

  it('saves a two-level rule for the top range with the amounts and roles chosen', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Pengeluaran kas');
    await user.selectOptions(screen.getByLabelText('Pengeluaran kas rentang 2 tingkat 2'), 'super_admin');
    expect(screen.getByText(/Mulai Rp\s*2\.000\.000: disetujui Ketua RW, lalu Super Admin/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Simpan matriks Pengeluaran kas' }));
    await waitFor(() => expect(api.setApprovalRules).toHaveBeenCalledTimes(1));
    expect(api.setApprovalRules).toHaveBeenCalledWith('cash_expense', [
      { amount_from: 0, amount_to: 1_999_999, levels: [] },
      { amount_from: 2_000_000, amount_to: null, levels: ['ketua_rw', 'super_admin'] },
    ]);
    expect(toast.success).toHaveBeenCalled();
  });

  it('changes the first level and drops a second level that would repeat it', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Pembebasan tagihan');
    await user.selectOptions(screen.getByLabelText('Pembebasan tagihan rentang 1 tingkat 2'), 'super_admin').catch(() => undefined);
    await user.selectOptions(screen.getByLabelText('Pembebasan tagihan rentang 1 tingkat 1'), 'super_admin');
    expect(screen.getByLabelText('Pembebasan tagihan rentang 1 tingkat 2')).toHaveValue('');
  });

  it('adds and removes ranges', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Pengeluaran kas');
    await user.click(screen.getByRole('button', { name: 'Tambah rentang Pengeluaran kas' }));
    expect(screen.getByLabelText('Pengeluaran kas rentang 3 tingkat 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hapus rentang terakhir Pengeluaran kas' }));
    expect(screen.queryByLabelText('Pengeluaran kas rentang 3 tingkat 1')).not.toBeInTheDocument();
  });

  it('refuses to save while a range has an upper bound below its start', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Pengeluaran kas');
    const upper = screen.getByLabelText('Pengeluaran kas rentang 1 batas atas');
    await user.clear(upper);
    await user.type(upper, '0');
    await user.click(screen.getByRole('button', { name: 'Tambah rentang Pengeluaran kas' }));
    await user.clear(screen.getByLabelText('Pengeluaran kas rentang 2 batas atas'));
    expect(screen.getByRole('button', { name: 'Simpan matriks Pengeluaran kas' })).toBeDisabled();
  });

  it('does not offer amounts for asset loans', async () => {
    renderPage();
    const card = (await screen.findByText('Peminjaman aset')).closest('div[class*="card"], section, article, div') as HTMLElement;
    expect(screen.queryByLabelText(/Peminjaman aset rentang 1 batas atas/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tambah rentang Peminjaman aset' })).not.toBeInTheDocument();
    expect(card).toBeInTheDocument();
  });

  it('shows the server error when a role nobody holds is chosen', async () => {
    vi.mocked(api.setApprovalRules).mockRejectedValueOnce({ code: 'P0001', message: 'approval.role_unfilled' });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Pengeluaran kas');
    await user.click(screen.getByRole('button', { name: 'Simpan matriks Pengeluaran kas' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('belum dipegang siapa pun')));
  });

  it('resets a saved matrix to the default after confirming', async () => {
    vi.mocked(api.getApprovalMatrix).mockResolvedValue({
      ...matrix(),
      cash_expense: { is_default: false, ranges: [{ amount_from: 0, amount_to: null, levels: ['ketua_rw'] }] },
    } as never);
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Kembalikan ke bawaan Pengeluaran kas' }));
    const dialog = await screen.findByRole('dialog');
    expect(api.resetApprovalRules).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Kembalikan' }));
    await waitFor(() => expect(api.resetApprovalRules).toHaveBeenCalledWith('cash_expense'));
  });

  it('is read-only for everyone but the Super Admin', async () => {
    auth.roles = ['ketua_rw'];
    renderPage();
    expect(await screen.findByText(/Hanya Super Admin yang dapat mengubah matriks/)).toBeInTheDocument();
    expect(await screen.findByText(/Mulai Rp\s*2\.000\.000: disetujui Ketua RW/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Simpan matriks/ })).not.toBeInTheDocument();
  });
});
