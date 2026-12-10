import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BillingRatesPage } from './BillingRatesPage';
import * as billingApi from './api';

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
  useAuth: () => ({ claims: { estate_id: 'est-1', roles: ['bendahara'], rt_scopes: [] } }),
}));

vi.mock('./api', () => ({
  listBillingRates: vi.fn(async () => [
    {
      id: 'rate-1',
      estate_id: 'est-1',
      bill_type: 'ipl',
      amount: 150000,
      effective_from: '2026-01-01',
      note: 'Tarif awal',
      created_by: 'bend-1',
      created_at: '2026-01-01',
    },
  ]),
  setBillingRate: vi.fn(async () => 'rate-2'),
  generateMonthlyBills: vi.fn(async () => 60),
}));

describe('BillingRatesPage', () => {
  it('renders existing IPL tariff and triggers monthly bill generation', async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <BillingRatesPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/150\.000/)).toBeInTheDocument();
    expect(screen.getByText('Tarif awal')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Terbitkan Tagihan Bulan Ini' }));
    expect(billingApi.generateMonthlyBills).toHaveBeenCalledWith(
      'est-1',
      expect.stringMatching(/^\d{4}-\d{2}-01$/),
    );
  });
});
