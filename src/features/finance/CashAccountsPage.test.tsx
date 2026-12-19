import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CashAccountsPage } from './CashAccountsPage';
import * as financeApi from './api';

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>(
    '@tanstack/react-router',
  );
  return {
    ...actual,
    Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
      <a href={to}>{children}</a>
    ),
  };
});

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: { estate_id: 'est-1', roles: ['bendahara'], rt_scopes: [] } }),
}));

vi.mock('./api', () => ({
  listCashAccounts: vi.fn(async () => [
    {
      id: 'acc-bca',
      estate_id: 'est-1',
      name: 'BCA Perumahan KIR 2',
      type: 'bank',
      bank_name: 'BCA',
      account_number: '7410889900',
      account_holder: 'Paguyuban KIR 2',
      is_payment_destination: true,
      for_ipl: true,
      for_levy: true,
      opening_balance: 25000000,
      opening_date: '2026-01-01',
      is_active: true,
      created_at: '2026-01-01',
      updated_at: '2026-01-01',
    },
  ]),
  listCashBalances: vi.fn(async () => [
    {
      cash_account_id: 'acc-bca',
      estate_id: 'est-1',
      name: 'BCA Perumahan KIR 2',
      type: 'bank',
      balance: 26500000,
    },
  ]),
  listCashCategories: vi.fn(async () => [
    {
      id: 'cat-ipl',
      estate_id: 'est-1',
      direction: 'in',
      code: 'ipl',
      name: 'IPL',
      is_system: true,
      is_active: true,
      sort_order: 1,
    },
  ]),
  getFinanceSettings: vi.fn(async () => ({
    estate_id: 'est-1',
    ipl_due_day: 10,
    unique_code_enabled: false,
    late_fee_enabled: false,
    late_fee_amount: 0,
    expense_approval_threshold: 2000000,
    voting_right: 'occupant',
    panic_neighbor_delay_seconds: 10,
    panic_escalation_seconds: 60,
    panic_max_per_hour: 3,
    security_post_phone: '6281200000001',
    visitor_host_timeout_seconds: 180,
    default_payment_cash_account_id: 'acc-bca',
    privacy_policy_version: '2026-12-v1',
    updated_at: '2026-01-01',
  })),
  saveCashAccount: vi.fn(async () => undefined),
  deleteCashAccount: vi.fn(async () => undefined),
  createCashCategory: vi.fn(async () => undefined),
  toggleCashCategoryActive: vi.fn(async () => undefined),
  updateFinanceSettings: vi.fn(async () => undefined),
}));

describe('CashAccountsPage', () => {
  it('displays live cash balances and updates finance settings', async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <CashAccountsPage />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole('heading', { name: 'BCA Perumahan KIR 2' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/26\.500\.000/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Simpan Pengaturan' }));
    expect(financeApi.updateFinanceSettings).toHaveBeenCalled();
  });

  it('leaves approval of expenses to the approval matrix: no threshold field, a link instead', async () => {
    const user = userEvent.setup();
    vi.mocked(financeApi.updateFinanceSettings).mockClear();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <CashAccountsPage />
      </QueryClientProvider>,
    );
    await screen.findByRole('heading', { name: 'BCA Perumahan KIR 2' });
    expect(screen.queryByText(/Ambang persetujuan pengeluaran/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Buka Matriks Persetujuan' })).toHaveAttribute(
      'href',
      '/admin/pengaturan/persetujuan',
    );

    await user.click(screen.getByRole('button', { name: 'Simpan Pengaturan' }));
    expect(financeApi.updateFinanceSettings).toHaveBeenCalledTimes(1);
    // saving the other settings must not overwrite the threshold the default rule still reads
    expect(vi.mocked(financeApi.updateFinanceSettings).mock.calls[0]?.[0]).not.toHaveProperty(
      'expense_approval_threshold',
    );
  });

  it('shows which bill types each account is used for', async () => {
    const account = (id: string, name: string, forIpl: boolean, forLevy: boolean) => ({
      id,
      estate_id: 'est-1',
      name,
      type: 'bank',
      bank_name: 'BCA',
      account_number: '123',
      account_holder: 'Paguyuban',
      is_payment_destination: true,
      for_ipl: forIpl,
      for_levy: forLevy,
      opening_balance: 0,
      opening_date: '2026-01-01',
      is_active: true,
      created_at: '2026-01-01',
      updated_at: '2026-01-01',
    });
    vi.mocked(financeApi.listCashAccounts).mockResolvedValueOnce([
      account('acc-ipl', 'Rekening IPL', true, false),
      account('acc-levy', 'Rekening Insidental', false, true),
      account('acc-both', 'Rekening Umum', true, true),
    ] as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <CashAccountsPage />
      </QueryClientProvider>,
    );

    await screen.findByRole('heading', { name: 'Rekening IPL' });
    const card = (name: string) => screen.getByRole('heading', { name }).closest('[data-slot="card"]') as HTMLElement;
    expect(within(card('Rekening IPL')).getByText('Iuran IPL')).toBeInTheDocument();
    expect(within(card('Rekening IPL')).queryByText('Iuran Insidental')).not.toBeInTheDocument();
    expect(within(card('Rekening Insidental')).getByText('Iuran Insidental')).toBeInTheDocument();
    expect(within(card('Rekening Insidental')).queryByText('Iuran IPL')).not.toBeInTheDocument();
    expect(within(card('Rekening Umum')).getByText('Iuran IPL')).toBeInTheDocument();
    expect(within(card('Rekening Umum')).getByText('Iuran Insidental')).toBeInTheDocument();
  });

  describe('flagging an account for a bill type', () => {
    beforeEach(() => {
      vi.mocked(financeApi.saveCashAccount).mockClear();
      vi.mocked(toast.error).mockClear();
    });

    async function openEditDialog() {
      const user = userEvent.setup();
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={client}>
          <CashAccountsPage />
        </QueryClientProvider>,
      );
      await screen.findByRole('heading', { name: 'BCA Perumahan KIR 2' });
      await user.click(screen.getByRole('button', { name: 'Ubah Akun' }));
      return { user, dialog: await screen.findByRole('dialog') };
    }

    it('saves an account as used only for incidental levies', async () => {
      const { user, dialog } = await openEditDialog();
      await user.click(within(dialog).getByRole('switch', { name: 'Iuran IPL bulanan' }));
      await user.click(within(dialog).getByRole('button', { name: 'Simpan Akun Kas' }));
      await waitFor(() =>
        expect(financeApi.saveCashAccount).toHaveBeenCalledWith(
          expect.objectContaining({ id: 'acc-bca', forIpl: false, forLevy: true }),
        ),
      );
    });

    it('refuses a transfer account that is used for neither bill type', async () => {
      const { user, dialog } = await openEditDialog();
      await user.click(within(dialog).getByRole('switch', { name: 'Iuran IPL bulanan' }));
      await user.click(within(dialog).getByRole('switch', { name: 'Iuran Insidental' }));
      await user.click(within(dialog).getByRole('button', { name: 'Simpan Akun Kas' }));
      expect(financeApi.saveCashAccount).not.toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('minimal satu jenis iuran'));
    });
  });

  describe('deleting an account', () => {
    beforeEach(() => {
      vi.mocked(financeApi.deleteCashAccount).mockClear();
      vi.mocked(financeApi.saveCashAccount).mockClear();
      vi.mocked(toast.success).mockClear();
      vi.mocked(toast.error).mockClear();
    });

    async function openEditDialog() {
      const user = userEvent.setup();
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={client}>
          <CashAccountsPage />
        </QueryClientProvider>,
      );
      await screen.findByRole('heading', { name: 'BCA Perumahan KIR 2' });
      await user.click(screen.getByRole('button', { name: 'Ubah Akun' }));
      return { user, dialog: await screen.findByRole('dialog') };
    }

    it('deletes only after the treasurer confirms', async () => {
      const { user, dialog } = await openEditDialog();
      await user.click(within(dialog).getByRole('button', { name: 'Hapus Akun' }));
      expect(financeApi.deleteCashAccount).not.toHaveBeenCalled();
      const confirm = await screen.findByRole('dialog', { name: 'Hapus akun kas?' });
      await user.click(within(confirm).getByRole('button', { name: 'Hapus' }));
      await waitFor(() => expect(financeApi.deleteCashAccount).toHaveBeenCalledWith('acc-bca'));
      expect(toast.success).toHaveBeenCalledWith('Akun kas dihapus.');
    });

    it('tells why an account with history cannot be deleted', async () => {
      vi.mocked(financeApi.deleteCashAccount).mockRejectedValueOnce({
        code: 'P0001',
        message: 'finance.account_has_transactions',
      });
      const { user, dialog } = await openEditDialog();
      await user.click(within(dialog).getByRole('button', { name: 'Hapus Akun' }));
      await user.click(within(await screen.findByRole('dialog', { name: 'Hapus akun kas?' })).getByRole('button', { name: 'Hapus' }));
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('riwayat transaksi')),
      );
      expect(toast.success).not.toHaveBeenCalled();
    });

    it('can turn an account off instead', async () => {
      const { user, dialog } = await openEditDialog();
      await user.click(within(dialog).getByRole('switch', { name: /Akun aktif/ }));
      await user.click(within(dialog).getByRole('button', { name: 'Simpan Akun Kas' }));
      await waitFor(() =>
        expect(financeApi.saveCashAccount).toHaveBeenCalledWith(
          expect.objectContaining({ id: 'acc-bca', isActive: false }),
        ),
      );
    });
  });
});
