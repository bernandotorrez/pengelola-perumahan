import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminClubsPage } from './AdminClubsPage';
import * as clubApi from './api';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: { estate_id: 'est-1', roles: ['sekretaris'], rt_scopes: [] } }),
}));

vi.mock('./api', () => ({
  listClubs: vi.fn(),
  createClub: vi.fn(async () => undefined),
  updateClub: vi.fn(async () => undefined),
  setClubActive: vi.fn(async () => undefined),
  listClubMembers: vi.fn(),
  removeClubMember: vi.fn(async () => undefined),
}));

const club = (over: Record<string, unknown> = {}) => ({
  id: 'club-1',
  name: 'Klub Bulu Tangkis',
  sport: 'Bulu tangkis',
  description: null,
  is_active: true,
  member_count: 3,
  is_member: false,
  next_event_at: null,
  ...over,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AdminClubsPage />
    </QueryClientProvider>,
  );
}

describe('AdminClubsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(clubApi.listClubs).mockResolvedValue([club()] as never);
    vi.mocked(clubApi.listClubMembers).mockResolvedValue([
      { user_id: 'u-1', full_name: 'Bu Sari', joined_at: '2026-12-01T00:00:00Z' },
    ] as never);
  });

  it('creates a club in the estate of the signed-in board member', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Klub Bulu Tangkis');
    await user.click(screen.getByRole('button', { name: 'Tambah Klub' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Nama klub/), 'Klub Futsal');
    await user.type(within(dialog).getByLabelText(/Cabang olahraga/), 'Futsal');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    await waitFor(() =>
      expect(clubApi.createClub).toHaveBeenCalledWith('est-1', {
        name: 'Klub Futsal',
        sport: 'Futsal',
        description: '',
      }),
    );
  });

  it('does not save a name that is too short', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Klub Bulu Tangkis');
    await user.click(screen.getByRole('button', { name: 'Tambah Klub' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Nama klub/), 'Ab');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    expect(clubApi.createClub).not.toHaveBeenCalled();
  });

  it('turns a club off and on again', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Nonaktifkan klub Klub Bulu Tangkis' }));
    await waitFor(() => expect(clubApi.setClubActive).toHaveBeenCalledWith('club-1', false));
  });

  it('lists the members and lets the board remove one', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Lihat anggota klub Klub Bulu Tangkis' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Bu Sari')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Keluarkan Bu Sari dari klub' }));
    await waitFor(() => expect(clubApi.removeClubMember).toHaveBeenCalledWith('club-1', 'u-1'));
  });
});
