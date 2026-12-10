import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LeviesPage } from './LeviesPage';
import * as billingApi from './api';

vi.mock('./api', () => ({
  listLevies: vi.fn(async () => [
    {
      id: 'levy-1',
      estate_id: 'est-1',
      name: 'Iuran Perbaikan Gerbang',
      description: 'Penggantian palang otomatis',
      amount: 100000,
      due_date: '2026-12-20',
      audience_rt_ids: null,
      cash_account_id: null,
      status: 'published',
      created_by: 'bend-1',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
  ]),
  createAndPublishLevy: vi.fn(async () => 60),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: () => ({
        order: async () => ({
          data: [{ id: 'rt-1', number: 1, name: 'RT 01' }],
          error: null,
        }),
      }),
    })),
  },
}));

describe('LeviesPage', () => {
  it('renders incidental levies and creates + publishes a new levy', async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <LeviesPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Iuran Perbaikan Gerbang')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Buat Iuran Insidental' }));
    await user.type(screen.getByLabelText(/Nama iuran/), 'Dana Sosial');
    const dueInput = screen.getByLabelText(/Jatuh tempo/);
    await user.type(dueInput, '2026-12-30');
    await user.click(screen.getByRole('button', { name: 'Terbitkan Tagihan Iuran' }));

    expect(billingApi.createAndPublishLevy).toHaveBeenCalled();
  });
});
