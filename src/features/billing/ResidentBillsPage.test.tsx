import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ResidentBillsPage } from './ResidentBillsPage';
import { ResidentPaymentHistoryPage } from './ResidentPaymentHistoryPage';
import * as billingApi from './api';

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>(
    '@tanstack/react-router',
  );
  return {
    ...actual,
    Link: ({
      children,
      to,
    }: {
      children: React.ReactNode;
      to: string;
      params?: Record<string, string>;
    }) => <a href={to}>{children}</a>,
  };
});

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    claims: {
      estate_id: 'est-1',
      occupied_unit_ids: ['unit-c12'],
      owned_unit_ids: [],
      roles: ['warga'],
      rt_scopes: [],
    },
  }),
}));

vi.mock('./api', () => ({
  listMyBillingUnits: vi.fn(async () => [{ id: 'unit-c12', label: 'C-12', rt_id: 'rt-3' }]),
  getUnitBalance: vi.fn(async () => ({
    unit_id: 'unit-c12',
    unpaid_count: 1,
    unpaid_total: 150000,
    pending_total: 0,
    waiver_pending_total: 0,
    credit_balance: 50000,
  })),
  listUnitBills: vi.fn(async () => [
    {
      id: 'bill-1',
      estate_id: 'est-1',
      unit_id: 'unit-c12',
      rt_id: 'rt-3',
      block_id: 'blk-c',
      bill_type: 'ipl',
      period: '2026-12-01',
      levy_id: null,
      asset_loan_id: null,
      description: 'IPL 12/2026',
      amount: 150000,
      due_date: '2026-12-10',
      status: 'unpaid',
      paid_at: null,
      waived_reason: null,
      waived_by: null,
      waive_approved_by: null,
      cancelled_reason: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
  ]),
  listUnitPayments: vi.fn(async () => [
    {
      id: 'pay-pending',
      estate_id: 'est-1',
      unit_id: 'unit-c12',
      rt_id: 'rt-3',
      submitted_by: 'u-1',
      method: 'transfer',
      amount: 150000,
      unique_code: null,
      transfer_date: '2026-12-08',
      sender_bank: 'BRI',
      proof_paths: ['est-1/unit-c12/pay-pending/proof.jpg'],
      cash_account_id: 'acc-bca',
      status: 'pending',
      reviewed_by: null,
      reviewed_at: null,
      rejection_reason: null,
      gateway_provider: null,
      gateway_ref: null,
      note: null,
      created_at: '2026-12-08T01:00:00Z',
      updated_at: '2026-12-08T01:00:00Z',
      receipt: null,
      installments: [],
    },
  ]),
  cancelPendingPayment: vi.fn(async () => undefined),
  listBillItems: vi.fn(async () => [
    { id: 'i-1', estate_id: 'est-1', bill_id: 'bill-1', component_id: 'c-kas', name: 'Iuran Kas', amount: 20000, created_at: '2026-12-01T00:00:00Z' },
    { id: 'i-2', estate_id: 'est-1', bill_id: 'bill-1', component_id: 'c-sec', name: 'Iuran Security', amount: 130000, created_at: '2026-12-01T00:00:00Z' },
  ]),
}));

describe('ResidentBillsPage & ResidentPaymentHistoryPage', () => {
  it('shows unpaid total, deposit credit balance, and bills list', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ResidentBillsPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('IPL 12/2026')).toBeInTheDocument();
    expect(screen.getByText(/^Rp\s*50\.000$/)).toBeInTheDocument();
  });

  it('shows the component breakdown under a bill that has items', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ResidentBillsPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Iuran Kas')).toBeInTheDocument();
    expect(screen.getByText('Iuran Security')).toBeInTheDocument();
    expect(billingApi.listBillItems).toHaveBeenCalledWith(['bill-1']);
  });

  it('shows progress, the instalment badge and the remaining balance for a part-paid bill', async () => {
    vi.mocked(billingApi.getUnitBalance).mockResolvedValueOnce({
      unit_id: 'unit-c12',
      unpaid_count: 1,
      unpaid_total: 30000,
      pending_total: 0,
      waiver_pending_total: 0,
      credit_balance: 0,
      remaining_total: 30000,
      installment_bill_count: 1,
      paid_in_installments_total: 120000,
    });
    const [bill] = await billingApi.listUnitBills('unit-c12');
    vi.mocked(billingApi.listUnitBills).mockResolvedValueOnce([{ ...bill!, paid_amount: 120000 }]);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ResidentBillsPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('progressbar', { name: 'Progres pembayaran' })).toHaveAttribute(
      'aria-valuenow',
      '120000',
    );
    expect(screen.getAllByText('Dicicil').length).toBeGreaterThan(0);
    expect(screen.getByText('Sedang Dicicil')).toBeInTheDocument();
  });

  it('cancels a pending payment submission from history', async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ResidentPaymentHistoryPage />
      </QueryClientProvider>,
    );

    const cancelBtn = await screen.findByRole('button', { name: 'Batalkan Kiriman' });
    await user.click(cancelBtn);
    expect(billingApi.cancelPendingPayment).toHaveBeenCalledWith('pay-pending');
  });

  it('shows which installment a payment was and what is left', async () => {
    const base = (await billingApi.listUnitPayments('unit-c12'))[0]!;
    vi.mocked(billingApi.listUnitPayments).mockResolvedValueOnce([
      {
        ...base,
        id: 'pay-2',
        status: 'approved',
        amount: 50000,
        installments: [{ billId: 'bill-1', number: 2, remaining: 50000, label: 'IPL 2026-12' }],
      },
      {
        ...base,
        id: 'pay-3',
        status: 'approved',
        amount: 50000,
        installments: [{ billId: 'bill-1', number: 3, remaining: 0, label: 'IPL 2026-12' }],
      },
    ]);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ResidentPaymentHistoryPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Cicilan ke-2')).toBeInTheDocument();
    expect(screen.getByText(/sisa\s*Rp\s*50\.000/)).toBeInTheDocument();
    expect(screen.getByText('Cicilan ke-3')).toBeInTheDocument();
    expect(screen.getByText('lunas')).toBeInTheDocument();
  });
});
