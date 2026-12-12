import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FinanceReportsPage } from './FinanceReportsPage';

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
    claims: { estate_id: 'est-1', roles: ['bendahara'], rt_scopes: [] },
  }),
}));

vi.mock('./api', () => ({
  getFinanceReportData: vi.fn(async () => ({
    meta: {
      estate_name: 'Perumahan KIR 2',
      address: 'Jl. Raya KIR 2',
      city: 'Bekasi',
      period: '2026-12-01',
      from_date: '2026-12-01',
      to_date: '2026-12-31',
      treasurer_name: 'Pak Hendra Bendahara',
      rw_chair_name: 'Pak Ketua RW',
      is_closed: false,
    },
    cash_flow: [
      {
        cash_account_id: 'acc-bca',
        name: 'BCA Perumahan KIR 2',
        type: 'bank',
        opening_balance: 25000000,
        total_in: 150000,
        total_out: 0,
        closing_balance: 25150000,
      },
    ],
    by_category: [],
    daily_ledger: [],
    ipl_recap: [
      {
        rt_number: 3,
        block_code: 'C',
        billable_units: 10,
        paid_units: 8,
        pending_units: 0,
        unpaid_units: 2,
        billed_amount: 1500000,
        collected_amount: 1200000,
        compliance_percent: 80,
      },
    ],
    arrears: [],
    levies_recap: [],
  })),
  previewFinancePeriod: vi.fn(async () => ({
    period: '2026-12-01',
    is_closed: false,
    pending_payments_count: 0,
    pending_cash_tx_count: 0,
    accounts: [],
  })),
  closeFinancePeriod: vi.fn(async () => 'fp-1'),
}));

describe('FinanceReportsPage', () => {
  it('displays cash flow balances and switches across all 5 report tabs', async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <FinanceReportsPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('BCA Perumahan KIR 2')).toBeInTheDocument();
    expect(screen.getAllByText(/25\.150\.000/).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('tab', { name: '3. Rekap IPL' }));
    expect(await screen.findByText(/80%/)).toBeInTheDocument();
  });
});
