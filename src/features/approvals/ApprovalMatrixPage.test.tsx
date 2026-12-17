import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithRouter } from '@/test/renderWithRouter';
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
  getRoleLabels: vi.fn(async () => ({ ketua_rw: 'Ketua Paguyuban', bendahara: 'Bendahara' })),
  setRoleLabels: vi.fn(async () => undefined),
}));
vi.mock('@/features/rbac/api', () => ({
  listEstateRoles: vi.fn(async () => [
    { id: 'w1', name: 'Wakil Ketua', description: '', baseRoles: ['ketua_rw'], holderCount: 1, holders: [], createdAt: '', updatedAt: '' },
    { id: 's1', name: 'Seksi Keamanan', description: '', baseRoles: ['koordinator_security'], holderCount: 1, holders: [], createdAt: '', updatedAt: '' },
  ]),
}));

const ref = (r: string, name: string) => ({ ref: r, kind: r.startsWith('custom:') ? 'custom' : 'role', name });
const rw = ref('ketua_rw', 'Ketua Paguyuban');
const none = { is_default: true, ranges: [{ amount_from: 0, amount_to: null, levels: [] }] };
const matrix = () => ({
  cash_expense: {
    is_default: true,
    ranges: [
      { amount_from: 0, amount_to: 1_999_999, levels: [] },
      { amount_from: 2_000_000, amount_to: null, levels: [[rw]] },
    ],
  },
  bill_waiver: { is_default: true, ranges: [{ amount_from: 0, amount_to: null, levels: [[rw]] }] },
  receipt_void: none,
  levy_publish: none,
  asset_loan: none,
});

function renderPage() {
  renderWithRouter(<ApprovalMatrixPage />);
}

const group = (name: string) => screen.getByRole('group', { name });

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
    expect(screen.getByText(/Mulai Rp\s*2\.000\.000: disetujui Ketua Paguyuban/)).toBeInTheDocument();
    expect(screen.getAllByText('Bawaan sistem').length).toBeGreaterThanOrEqual(5);
  });

  it('saves a second level from another role', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Pengeluaran kas');
    await user.click(within(group('Pengeluaran kas rentang 2 tingkat 1')).getByLabelText('Ketua Paguyuban'));
    // unchecking the only first-level approver means nobody at all; check it again, then add level 2
    await user.click(within(group('Pengeluaran kas rentang 2 tingkat 1')).getByLabelText('Ketua Paguyuban'));
    await user.click(within(group('Pengeluaran kas rentang 2 tingkat 2 (opsional)')).getByLabelText('Bendahara'));
    expect(screen.getByText(/Mulai Rp\s*2\.000\.000: disetujui Ketua Paguyuban, lalu Bendahara/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Simpan matriks Pengeluaran kas' }));
    await waitFor(() => expect(api.setApprovalRules).toHaveBeenCalledTimes(1));
    expect(api.setApprovalRules).toHaveBeenCalledWith('cash_expense', [
      { amount_from: 0, amount_to: 1_999_999, levels: [] },
      { amount_from: 2_000_000, amount_to: null, levels: [['ketua_rw'], ['bendahara']] },
    ]);
    expect(toast.success).toHaveBeenCalled();
  });

  it('chains as many levels as the estate wants, offering a new empty level after each one', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Pengeluaran kas');
    const l = (n: number) => group(`Pengeluaran kas rentang 2 tingkat ${n}${n === 1 ? '' : ' (opsional)'}`);
    expect(screen.queryByRole('group', { name: 'Pengeluaran kas rentang 2 tingkat 3 (opsional)' })).not.toBeInTheDocument();
    await user.click(within(l(2)).getByLabelText('Sekretaris'));
    await user.click(within(l(3)).getByLabelText('Wakil Ketua'));
    expect(screen.queryByRole('group', { name: 'Pengeluaran kas rentang 2 tingkat 5 (opsional)' })).not.toBeInTheDocument();
    await user.click(within(l(4)).getByLabelText('Bendahara'));
    // an approver already on another level cannot be picked again
    expect(within(l(4)).getByLabelText('Ketua Paguyuban')).toBeDisabled();
    expect(
      screen.getByText(/Mulai Rp\s*2\.000\.000: disetujui Ketua Paguyuban, lalu Sekretaris, lalu Wakil Ketua, lalu Bendahara/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Simpan matriks Pengeluaran kas' }));
    await waitFor(() => expect(api.setApprovalRules).toHaveBeenCalledTimes(1));
    expect(api.setApprovalRules).toHaveBeenCalledWith('cash_expense', [
      { amount_from: 0, amount_to: 1_999_999, levels: [] },
      { amount_from: 2_000_000, amount_to: null, levels: [['ketua_rw'], ['sekretaris'], ['custom:w1'], ['bendahara']] },
    ]);
  });

  it('moves later levels up when a middle level is emptied', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Pengeluaran kas');
    const l = (n: number) => group(`Pengeluaran kas rentang 2 tingkat ${n}${n === 1 ? '' : ' (opsional)'}`);
    await user.click(within(l(2)).getByLabelText('Sekretaris'));
    await user.click(within(l(3)).getByLabelText('Bendahara'));
    await user.click(within(l(2)).getByLabelText('Sekretaris'));
    expect(screen.getByText(/Mulai Rp\s*2\.000\.000: disetujui Ketua Paguyuban, lalu Bendahara/)).toBeInTheDocument();
    expect(within(l(2)).getByLabelText('Bendahara')).toBeChecked();
  });

  it('lets one level name several approvers, including a custom role (any of them may approve)', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Pengeluaran kas');
    await user.click(await within(group('Pengeluaran kas rentang 2 tingkat 1')).findByLabelText('Wakil Ketua'));
    expect(screen.getByText(/Mulai Rp\s*2\.000\.000: disetujui Ketua Paguyuban atau Wakil Ketua/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Simpan matriks Pengeluaran kas' }));
    await waitFor(() => expect(api.setApprovalRules).toHaveBeenCalled());
    expect(api.setApprovalRules).toHaveBeenCalledWith('cash_expense', [
      { amount_from: 0, amount_to: 1_999_999, levels: [] },
      { amount_from: 2_000_000, amount_to: null, levels: [['ketua_rw', 'custom:w1']] },
    ]);
  });

  it('offers only custom roles whose bundle can open the screens involved', async () => {
    renderPage();
    await screen.findByText('Pengeluaran kas');
    const level1 = group('Pengeluaran kas rentang 2 tingkat 1');
    expect(await within(level1).findByLabelText('Wakil Ketua')).toBeInTheDocument();
    expect(within(level1).queryByLabelText('Seksi Keamanan')).not.toBeInTheDocument();
  });

  it('does not offer Admin Sistem as an approver', async () => {
    renderPage();
    await screen.findByText('Pengeluaran kas');
    expect(screen.queryByLabelText('Admin Sistem')).not.toBeInTheDocument();
  });

  it('still shows Admin Sistem on an older rule that names it, so it can be taken out', async () => {
    const user = userEvent.setup();
    const older = matrix() as ReturnType<typeof matrix>;
    older.cash_expense.ranges[1] = {
      amount_from: 2_000_000,
      amount_to: null,
      levels: [[rw], [ref('super_admin', 'Admin Sistem')]],
    } as never;
    vi.mocked(api.getApprovalMatrix).mockResolvedValue(older as never);
    renderPage();
    await screen.findByText('Pengeluaran kas');
    const level2 = group('Pengeluaran kas rentang 2 tingkat 2 (opsional)');
    expect(within(level2).getByLabelText('Admin Sistem')).toBeChecked();
    await user.click(within(level2).getByLabelText('Admin Sistem'));
    expect(screen.getByText(/Mulai Rp\s*2\.000\.000: disetujui Ketua Paguyuban$/)).toBeInTheDocument();
    expect(screen.queryByText(/lalu Admin Sistem/)).not.toBeInTheDocument();
  });

  it('offers a second level only after a first one, and keeps one approver off both levels', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Peminjaman aset');
    expect(screen.queryByRole('group', { name: 'Peminjaman aset rentang 1 tingkat 2 (opsional)' })).not.toBeInTheDocument();
    await user.click(within(group('Peminjaman aset rentang 1 tingkat 1')).getByLabelText('Ketua Paguyuban'));
    const level2 = group('Peminjaman aset rentang 1 tingkat 2 (opsional)');
    expect(within(level2).getByLabelText('Ketua Paguyuban')).toBeDisabled();
    expect(within(level2).getByLabelText('Sekretaris')).toBeEnabled();
    await user.click(within(group('Peminjaman aset rentang 1 tingkat 1')).getByLabelText('Ketua Paguyuban'));
    expect(screen.queryByRole('group', { name: 'Peminjaman aset rentang 1 tingkat 2 (opsional)' })).not.toBeInTheDocument();
  });

  it('adds and removes ranges', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Pengeluaran kas');
    await user.click(screen.getByRole('button', { name: 'Tambah rentang Pengeluaran kas' }));
    expect(screen.getByRole('group', { name: 'Pengeluaran kas rentang 3 tingkat 1' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hapus rentang terakhir Pengeluaran kas' }));
    expect(screen.queryByRole('group', { name: 'Pengeluaran kas rentang 3 tingkat 1' })).not.toBeInTheDocument();
  });

  it('refuses to save while a range has an upper bound below its start', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Pengeluaran kas');
    await user.click(screen.getByRole('button', { name: 'Tambah rentang Pengeluaran kas' }));
    await user.clear(screen.getByLabelText('Pengeluaran kas rentang 2 batas atas'));
    expect(screen.getByRole('button', { name: 'Simpan matriks Pengeluaran kas' })).toBeDisabled();
  });

  it('does not offer amounts, ranges or the treasurer for asset loans', async () => {
    renderPage();
    await screen.findByText('Peminjaman aset');
    expect(screen.queryByLabelText(/Peminjaman aset rentang 1 batas atas/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tambah rentang Peminjaman aset' })).not.toBeInTheDocument();
    expect(within(group('Peminjaman aset rentang 1 tingkat 1')).queryByLabelText('Bendahara')).not.toBeInTheDocument();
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
      cash_expense: { is_default: false, ranges: [{ amount_from: 0, amount_to: null, levels: [[rw]] }] },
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
    expect(await screen.findByText(/Mulai Rp\s*2\.000\.000: disetujui Ketua Paguyuban/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Simpan matriks/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Nama jabatan')).not.toBeInTheDocument();
  });
});
