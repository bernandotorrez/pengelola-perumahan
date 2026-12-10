import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ResidentCashSummaryPage } from './ResidentCashSummaryPage';

vi.mock('@tanstack/react-router', async () => {
  const actual =
    await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return {
    ...actual,
    Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
      <a href={to}>{children}</a>
    ),
  };
});

vi.mock('./api', () => ({
  getResidentCashSummary: vi.fn(async () => ({
    balances: [{ cash_account_id: 'acc-1', name: 'BCA KIR 2', type: 'bank', balance: 25150000 }],
    monthly_trend: [{ period: '2026-12-01', total_in: 1500000, total_out: 400000 }],
    by_category: [{ direction: 'out', category_name: 'Kebersihan & Sampah', total: 400000 }],
    expenses: [
      {
        id: 'exp-1',
        trx_date: '2026-12-08',
        category_name: 'Kebersihan & Sampah',
        description: 'Angkut sampah bulanan',
        amount: 400000,
      },
    ],
  })),
}));

describe('ResidentCashSummaryPage', () => {
  it('renders resident cash balances, expenses, and accessible table toggle', async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ResidentCashSummaryPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('BCA KIR 2')).toBeInTheDocument();
    expect(screen.getByText('Angkut sampah bulanan')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Pemasukan dan pengeluaran per kategori' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Kebersihan & Sampah')).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Lihat sebagai tabel' }));
    expect(await screen.findByText('2026-12')).toBeInTheDocument();
  });
});
