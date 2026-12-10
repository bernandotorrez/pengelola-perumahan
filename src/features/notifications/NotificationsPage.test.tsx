import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithRouter } from '@/test/renderWithRouter';
import { NotificationsPage } from './NotificationsPage';
import * as api from './api';

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    session: { user: { id: 'user-1' } },
    refresh: vi.fn(),
  }),
}));

describe('NotificationsPage', () => {
  it('renders notifications, marks all read, and locks billing/panic preferences', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'listNotifications').mockResolvedValue([
      {
        id: 'n-1',
        estate_id: 'e-1',
        user_id: 'user-1',
        category: 'billing',
        title: 'Tagihan IPL terbit',
        body: 'Tagihan bulan ini siap dibayar.',
        link: '/tagihan',
        data: {},
        priority: 'normal',
        read_at: null,
        push_requested: true,
        push_sent_at: null,
        push_error: null,
        created_at: '2026-12-10T01:00:00Z',
      },
    ]);
    vi.spyOn(api, 'getNotificationPreferences').mockResolvedValue([]);
    const markAllSpy = vi.spyOn(api, 'markAllNotificationsRead').mockResolvedValue(1);

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    renderWithRouter(
      <QueryClientProvider client={qc}>
        <NotificationsPage />
      </QueryClientProvider>,
      { path: '/notifikasi' },
    );

    expect(await screen.findByText('Tagihan IPL terbit')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tandai semua dibaca' }));
    expect(markAllSpy).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Preferensi' }));
    expect(await screen.findByLabelText(/Darurat \/ Panic/)).toBeDisabled();
    expect(screen.getByLabelText(/Tagihan IPL/)).toBeDisabled();
    expect(screen.getByLabelText(/Pengumuman/)).toBeEnabled();
  });
});
