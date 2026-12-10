import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ComplianceDashboardPage } from './ComplianceDashboardPage';
import * as financeApi from './api';

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    claims: { estate_id: 'estate-1', roles: ['bendahara'], rt_scopes: [] },
    session: { user: { id: 'treasurer-1' } },
  }),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: () => ({
        eq: () => ({
          order: async () => ({
            data: [],
            error: null,
          }),
        }),
      }),
    })),
  },
}));

vi.mock('./api', () => ({
  arrearsPageSize: 20,
  getComplianceDashboard: vi.fn(async () => ({
    period: '2026-12-01',
    kpi: {
      billable_units: 60,
      paid_units: 45,
      pending_units: 5,
      unpaid_units: 10,
      billed_amount: 9000000,
      collected_amount: 6750000,
      compliance_percent: 75,
      arrears_amount: 300000,
      three_month_arrears: 1,
      pending_payments: 5,
    },
    trend_12m: [
      {
        period: '2026-12-01',
        billable_units: 60,
        paid_units: 45,
        collected_amount: 6750000,
        compliance_percent: 75,
      },
    ],
    heatmap: [
      {
        block_id: 'blk-c',
        block_code: 'C',
        sort_order: 5,
        period: '2026-12-01',
        billable_units: 10,
        paid_units: 9,
        compliance_percent: 90,
      },
    ],
    per_rt: [],
    per_block: [],
  })),
  getArrearsList: vi.fn(async () => [
    {
      unit_id: 'unit-c12',
      unit_label: 'C-12',
      rt_number: 3,
      billing_party: 'owner',
      responsible_name: 'Bu Sari',
      months_unpaid: 2,
      total_arrears: 300000,
      last_paid_period: '2026-10-01',
    },
  ]),
  sendPaymentReminders: vi.fn(async () => 1),
}));

describe('ComplianceDashboardPage', () => {
  it('renders KPIs, text+symbol heatmap cell, table toggle, and sends arrears reminder', async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ComplianceDashboardPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('90%')).toBeInTheDocument();
    expect(screen.getByText('C-12')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Lihat sebagai tabel' }));
    expect(await screen.findByText('45 / 60')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Pilih C-12' }));
    await user.click(screen.getByRole('button', { name: 'Kirim Pengingat (1)' }));
    expect(financeApi.sendPaymentReminders).toHaveBeenCalledWith(['unit-c12']);
  });
});
