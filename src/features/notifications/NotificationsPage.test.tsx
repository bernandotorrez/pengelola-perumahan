import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithRouter } from '@/test/renderWithRouter';
import { NotificationsPage } from './NotificationsPage';
import * as api from './api';

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    session: { user: { id: 'user-1' } },
    refresh: vi.fn(),
  }),
}));

const note = (n: number, over: Partial<api.NotificationRow> = {}): api.NotificationRow => ({
  id: `n-${String(n).padStart(2, '0')}`,
  estate_id: 'e-1',
  user_id: 'user-1',
  category: 'billing',
  title: `Notifikasi ${n}`,
  body: `Isi notifikasi ${n}`,
  link: null,
  data: {},
  priority: 'normal',
  read_at: '2026-12-10T02:00:00Z',
  push_requested: false,
  push_sent_at: null,
  push_error: null,
  // The higher the number, the older it is, so the list order is 1, 2, 3 ...
  created_at: new Date(Date.UTC(2026, 11, 20) - n * 60_000).toISOString(),
  ...over,
});

/** A fake server: 5 rows per call after the cursor, newest first. */
function serve(all: api.NotificationRow[]) {
  return vi.spyOn(api, 'listNotifications').mockImplementation(async (unreadOnly, cursor) => {
    const pool = unreadOnly ? all.filter((n) => n.read_at === null) : all;
    const start = cursor ? pool.findIndex((n) => n.id === cursor.id) + 1 : 0;
    const slice = pool.slice(start, start + api.NOTIFICATION_PAGE_SIZE + 1);
    const rows = slice.slice(0, api.NOTIFICATION_PAGE_SIZE);
    const last = rows[rows.length - 1];
    return {
      rows,
      next: slice.length > api.NOTIFICATION_PAGE_SIZE && last ? { created_at: last.created_at, id: last.id } : null,
    };
  });
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  renderWithRouter(
    <QueryClientProvider client={qc}>
      <NotificationsPage />
    </QueryClientProvider>,
    { path: '/notifikasi' },
  );
}

describe('NotificationsPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(api, 'getNotificationPreferences').mockResolvedValue([]);
    vi.spyOn(api, 'getUnreadNotificationsCount').mockResolvedValue(0);
  });

  it('renders notifications, marks all read, and locks billing/panic preferences', async () => {
    const user = userEvent.setup();
    serve([note(1, { title: 'Tagihan IPL terbit', body: 'Tagihan bulan ini siap dibayar.', link: '/tagihan', read_at: null })]);
    vi.spyOn(api, 'getUnreadNotificationsCount').mockResolvedValue(1);
    const markAllSpy = vi.spyOn(api, 'markAllNotificationsRead').mockResolvedValue(1);

    renderPage();

    expect(await screen.findByText('Tagihan IPL terbit')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Tandai semua dibaca' }));
    expect(markAllSpy).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Preferensi' }));
    expect(await screen.findByLabelText(/Darurat \/ Panic/)).toBeDisabled();
    expect(screen.getByLabelText(/Tagihan IPL/)).toBeDisabled();
    expect(screen.getByLabelText(/Pengumuman/)).toBeEnabled();
  });

  it('loads five notifications at a time and hides the button at the end', async () => {
    const user = userEvent.setup();
    const all = Array.from({ length: 12 }, (_, i) => note(i + 1));
    const spy = serve(all);
    renderPage();

    expect(await screen.findByText('Notifikasi 1')).toBeInTheDocument();
    expect(screen.getByText('Notifikasi 5')).toBeInTheDocument();
    expect(screen.queryByText('Notifikasi 6')).not.toBeInTheDocument();
    expect(spy).toHaveBeenLastCalledWith(false, null);

    await user.click(screen.getByRole('button', { name: 'Muat lebih banyak' }));
    expect(await screen.findByText('Notifikasi 10')).toBeInTheDocument();
    expect(screen.queryByText('Notifikasi 11')).not.toBeInTheDocument();
    expect(spy).toHaveBeenLastCalledWith(false, { created_at: all[4]!.created_at, id: 'n-05' });

    await user.click(screen.getByRole('button', { name: 'Muat lebih banyak' }));
    expect(await screen.findByText('Notifikasi 12')).toBeInTheDocument();
    expect(spy).toHaveBeenLastCalledWith(false, { created_at: all[9]!.created_at, id: 'n-10' });
    expect(screen.queryByRole('button', { name: 'Muat lebih banyak' })).not.toBeInTheDocument();
  });

  it('shows no load-more button when everything fits in one page', async () => {
    serve([note(1), note(2)]);
    renderPage();
    expect(await screen.findByText('Notifikasi 2')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Muat lebih banyak' })).not.toBeInTheDocument();
  });

  it('keeps a separate list for the unread tab', async () => {
    const user = userEvent.setup();
    const all = [note(1, { read_at: null }), note(2), note(3, { read_at: null }), note(4)];
    const spy = serve(all);
    renderPage();
    await screen.findByText('Notifikasi 4');

    await user.click(screen.getByRole('tab', { name: 'Belum dibaca' }));
    await waitFor(() => expect(spy).toHaveBeenCalledWith(true, null));
    expect(await screen.findByText('Notifikasi 3')).toBeInTheDocument();
    expect(screen.queryByText('Notifikasi 2')).not.toBeInTheDocument();
  });

  it('enables mark-all-read from the server unread count, not from the rows loaded so far', async () => {
    serve(Array.from({ length: 6 }, (_, i) => note(i + 1)));
    vi.spyOn(api, 'getUnreadNotificationsCount').mockResolvedValue(3);
    renderPage();
    await screen.findByText('Notifikasi 1');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tandai semua dibaca' })).toBeEnabled());
  });

  it('disables mark-all-read when the server has nothing unread', async () => {
    serve([note(1)]);
    renderPage();
    await screen.findByText('Notifikasi 1');
    expect(screen.getByRole('button', { name: 'Tandai semua dibaca' })).toBeDisabled();
  });

  it('shows the empty state when there are no notifications', async () => {
    serve([]);
    renderPage();
    expect(await screen.findByText('Belum ada notifikasi.')).toBeInTheDocument();
  });
});
