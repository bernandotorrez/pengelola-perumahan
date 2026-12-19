import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClubDirectoryPage } from './ClubDirectoryPage';
import * as clubApi from './api';

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>(
    '@tanstack/react-router',
  );
  return {
    ...actual,
    Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
  };
});

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('./api', () => ({
  listClubs: vi.fn(),
  joinClub: vi.fn(async () => undefined),
  leaveClub: vi.fn(async () => undefined),
}));

const club = (over: Record<string, unknown> = {}) => ({
  id: 'club-1',
  name: 'Klub Bulu Tangkis',
  sport: 'Bulu tangkis',
  description: 'Main tiap Sabtu sore',
  is_active: true,
  member_count: 12,
  is_member: false,
  next_event_at: '2099-03-07T10:00:00Z',
  ...over,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ClubDirectoryPage />
    </QueryClientProvider>,
  );
}

describe('ClubDirectoryPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(clubApi.listClubs).mockResolvedValue([
      club(),
      club({ id: 'club-2', name: 'Klub Senam', sport: 'Senam', member_count: 1, is_member: true, next_event_at: null }),
    ] as never);
  });

  it('lists the clubs with their members and the next activity', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Klub Bulu Tangkis' })).toBeInTheDocument();
    expect(screen.getByText('12 anggota')).toBeInTheDocument();
    expect(screen.getByText(/Kegiatan berikutnya:/)).toBeInTheDocument();
    expect(screen.getByText('Belum ada kegiatan terjadwal.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Lihat kalender kegiatan/ })).toHaveAttribute('href', '/kegiatan');
  });

  it('joins a club, which is what turns the notifications on', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Gabung klub Klub Bulu Tangkis' }));
    await waitFor(() => expect(clubApi.joinClub).toHaveBeenCalledWith('club-1'));
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('Klub Bulu Tangkis'));
  });

  it('lets a member leave', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByText('Anggota')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keluar dari klub Klub Senam' }));
    await waitFor(() => expect(clubApi.leaveClub).toHaveBeenCalledWith('club-2'));
    expect(clubApi.joinClub).not.toHaveBeenCalled();
  });

  it('says so when no club exists yet', async () => {
    vi.mocked(clubApi.listClubs).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('Belum ada klub.')).toBeInTheDocument();
  });

  it('shows the server error when joining fails', async () => {
    vi.mocked(clubApi.joinClub).mockRejectedValueOnce({ code: '42501', message: 'common.forbidden' });
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Gabung klub Klub Bulu Tangkis' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });
});
