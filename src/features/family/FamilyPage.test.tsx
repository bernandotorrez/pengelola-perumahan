import '@/app/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithRouter } from '@/test/renderWithRouter';
import { FamilyPage } from './FamilyPage';
import * as api from './api';

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    session: { user: { id: 'u-head' } },
    claims: {
      estate_id: 'e-1',
      roles: ['warga'],
      rt_scopes: [],
      household_id: 'hh-1',
      household_move_in: '2026-01-01',
      occupied_unit_ids: ['u-1'],
      owned_unit_ids: [],
      is_household_head: true,
      claims_version: 1,
      aal: 'aal1',
    },
  }),
}));

describe('FamilyPage', () => {
  it('renders household summary, members, and voting delegate selector for head', async () => {
    vi.spyOn(api, 'getMyFamilyBundle').mockResolvedValue({
      household: {
        id: 'hh-1',
        estate_id: 'e-1',
        unit_id: 'u-1',
        rt_id: 'rt-1',
        status: 'verified',
        occupancy: 'owner',
        head_resident_id: 'r-1',
        voting_delegate_resident_id: null,
        kk_number_masked: '3201••••••••9999',
        move_in_date: '2026-01-01',
        move_out_date: null,
        submitted_by: 'u-head',
        verified_by: null,
        verified_at: null,
        rejection_reason: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        unit_label: 'C-12',
        rt_number: 3,
      },
      residents: [
        {
          id: 'r-1',
          estate_id: 'e-1',
          household_id: 'hh-1',
          unit_id: 'u-1',
          rt_id: 'rt-1',
          user_id: 'u-head',
          full_name: 'Bu Sari',
          nickname: null,
          relationship: 'head',
          gender: 'female',
          birth_date: '1985-04-12',
          phone: null,
          religion: null,
          occupation: null,
          residency_status: 'permanent',
          nik_masked: '3201••••••••0001',
          is_active: true,
          joined_at: null,
          left_at: null,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
      ],
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderWithRouter(
      <QueryClientProvider client={qc}>
        <FamilyPage />
      </QueryClientProvider>,
      { path: '/keluarga' },
    );

    expect(await screen.findByText(/Rumah C-12/)).toBeInTheDocument();
    expect(screen.getByText('Bu Sari')).toBeInTheDocument();
    expect(screen.getByLabelText('Pilih delegasi voting')).toBeInTheDocument();
  });
});
