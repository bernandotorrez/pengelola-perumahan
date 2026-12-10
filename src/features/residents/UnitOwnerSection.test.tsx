import '@/app/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { UnitOwnerSection } from './UnitOwnerSection';

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          is: () => ({
            order: () => ({
              limit: () => ({
                maybeSingle: async () => ({
                  data: { full_name: 'Pak Landlord', phone: '6281111222333', email: null },
                  error: null,
                }),
              }),
            }),
          }),
        }),
      }),
    }),
    rpc: vi.fn(),
  },
}));

describe('UnitOwnerSection', () => {
  it('displays unit owner and billing party status', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <UnitOwnerSection
          unitId="unit-1"
          unitLabel="C-12"
          currentBillingParty="tenant"
          canEdit
        />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Pak Landlord')).toBeInTheDocument();
    expect(screen.getByText('Penyewa (tenant)')).toBeInTheDocument();
  });
});
