import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CashTransactionsPage } from './CashTransactionsPage';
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

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    claims: { estate_id: 'est-1', roles: ['bendahara', 'ketua_rw'], rt_scopes: [] },
  }),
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
      opening_balance: 25000000,
      opening_date: '2026-01-01',
      is_active: true,
      created_at: '2026-01-01',
      updated_at: '2026-01-01',
    },
  ]),
  listCashCategories: vi.fn(async () => [
    {
      id: 'cat-maint',
      estate_id: 'est-1',
      direction: 'out',
      code: 'maintenance',
      name: 'Perbaikan & Perawatan',
      is_system: true,
      is_active: true,
      sort_order: 6,
    },
  ]),
  listCashTransactions: vi.fn(async () => [
    {
      id: 'tx-1',
      estate_id: 'est-1',
      cash_account_id: 'acc-bca',
      category_id: 'cat-maint',
      direction: 'out',
      amount: 2500000,
      trx_date: '2026-12-08',
      description: 'Perbaikan pompa air',
      attachment_paths: [],
      payment_id: null,
      vendor_id: null,
      maintenance_ticket_id: null,
      status: 'pending_approval',
      is_reclassification: false,
      approved_by: null,
      approved_at: null,
      void_reason: null,
      voided_by: null,
      voided_at: null,
      created_by: 'bend-1',
      created_at: '2026-12-08',
      updated_at: '2026-12-08',
      account_name: 'BCA Perumahan KIR 2',
      category_name: 'Perbaikan & Perawatan',
    },
  ]),
  uploadCashTxAttachment: vi.fn(async () => 'est-1/cash-tx/nota.pdf'),
  recordCashTransaction: vi.fn(async () => 'tx-2'),
  decideCashTransaction: vi.fn(async () => undefined),
  voidCashTransaction: vi.fn(async () => undefined),
  transferBetweenCashAccounts: vi.fn(async () => undefined),
}));

describe('CashTransactionsPage', () => {
  it('renders pending expense transaction and triggers Ketua RW approval', async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <CashTransactionsPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Perbaikan pompa air')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Setujui' }));
    expect(financeApi.decideCashTransaction).toHaveBeenCalledWith('tx-1', true);
  });

  it('summarises the loaded transactions and labels every table cell for the stacked layout', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <CashTransactionsPage />
      </QueryClientProvider>,
    );

    const row = (await screen.findByText('Perbaikan pompa air')).closest('tr') as HTMLElement;
    expect(screen.getByText('Menunggu persetujuan RW')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Tabel transaksi kas' })).toBeInTheDocument();
    for (const cell of within(row).getAllByRole('cell')) {
      expect(cell).toHaveAttribute('data-label');
    }
  });
});
