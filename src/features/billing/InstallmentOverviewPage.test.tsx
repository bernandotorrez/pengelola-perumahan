import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { InstallmentOverviewPage } from './InstallmentOverviewPage';

vi.mock('./api', () => ({
  listInstallmentOverview: vi.fn(async () => ({
    total_remaining: 130000,
    total_bills: 1,
    rows: [
      {
        bill_id: 'b1',
        unit_id: 'u1',
        unit_label: 'C-12',
        rt_number: 3,
        period: '2026-12-01',
        amount: 150000,
        paid_amount: 20000,
        remaining: 130000,
        status: 'unpaid',
        installments_paid: 1,
        plan_mode: 'fixed',
        plan_count: 4,
        parts_left: 3,
      },
    ],
  })),
}));

describe('InstallmentOverviewPage', () => {
  it('lists houses paying in installments with what is left and the plan', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <InstallmentOverviewPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/Rumah C-12 · RT 3/)).toBeInTheDocument();
    expect(screen.getByText(/4 kali · 1 masuk · 3 cicilan lagi/)).toBeInTheDocument();
    expect(screen.getAllByText(/Rp\s*130\.000/).length).toBeGreaterThan(0);
  });
});
