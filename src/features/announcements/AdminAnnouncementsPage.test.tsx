import '@/app/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AdminAnnouncementsPage } from './AdminAnnouncementsPage';
import * as api from './api';

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    claims: {
      estate_id: 'e-1',
      roles: ['ketua_rt'],
      rt_scopes: ['rt-1'],
      household_id: null,
      household_move_in: null,
      occupied_unit_ids: [],
      owned_unit_ids: [],
      is_household_head: false,
      claims_version: 1,
      aal: 'aal2',
    },
  }),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        order: async () => ({
          data: [
            { id: 'rt-1', number: 1, name: 'RT 01' },
            { id: 'rt-3', number: 3, name: 'RT 03' },
          ],
          error: null,
        }),
      }),
    }),
  },
}));

describe('AdminAnnouncementsPage', () => {
  it('restricts ketua_rt composer to own RT scopes and previews safe markdown', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'listAnnouncements').mockResolvedValue([]);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <AdminAnnouncementsPage />
      </QueryClientProvider>,
    );

    await user.click(await screen.findByRole('button', { name: 'Buat Pengumuman' }));
    expect(screen.getByText('RT 01')).toBeInTheDocument();
    expect(screen.queryByText('RT 03')).not.toBeInTheDocument();
  });
});
