import '@/app/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { supabase } from '@/lib/supabase';
import { PopulationStatsPage } from './PopulationStatsPage';

describe('PopulationStatsPage', () => {
  it('renders aggregate KPIs and switches cleanly between chart and table view', async () => {
    const user = userEvent.setup();
    vi.spyOn(supabase, 'from').mockReturnValue({
      select: () => ({
        order: async () => ({
          data: [{ id: 'rt-1', number: 1, name: 'RT 01' }],
          error: null,
        }),
      }),
    } as never);

    vi.spyOn(supabase, 'rpc').mockResolvedValue({
      data: {
        total_units: 60,
        total_active_residents: 145,
        units_by_occupancy: { owner_occupied: 40, rented: 10, vacant: 10 },
        households_by_status: { verified: 50, pending_verification: 2 },
        by_gender: { male: 72, female: 73, unknown: 0 },
        by_residency_status: { permanent: 130, contract: 15 },
        by_age_group: { '0-5': 10, '6-17': 25, '18-59': 95, '60+': 15, unknown: 0 },
        by_rt: [{ rt_number: 1, rt_name: 'RT 01', units_count: 20, active_residents_count: 50 }],
      },
      error: null,
    } as never);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <PopulationStatsPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('60')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lihat sebagai tabel' }));
    expect(screen.getByRole('columnheader', { name: 'Kelompok Usia' })).toBeInTheDocument();
    expect(screen.getByText('60+ tahun')).toBeInTheDocument();
  });
});
