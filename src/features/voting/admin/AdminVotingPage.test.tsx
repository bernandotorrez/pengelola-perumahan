import '@/app/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithRouter } from '@/test/renderWithRouter';
import { AdminVotingPage } from './AdminVotingPage';
import * as adminApi from './api';
import type { Poll } from './api';

const auth = vi.hoisted(() => ({
  claims: {} as Record<string, unknown>,
}));

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ session: { user: { id: 'u-sec' } }, claims: auth.claims }),
}));

vi.mock('@/features/events/api', () => ({
  getEventTimezone: vi.fn().mockResolvedValue('Asia/Jakarta'),
  listEventRts: vi.fn().mockResolvedValue([
    { id: 'rt-1', number: 1 },
    { id: 'rt-3', number: 3 },
  ]),
  listEvents: vi.fn().mockResolvedValue([]),
}));

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  listAdminPolls: vi.fn(),
  listPollOptionLabels: vi.fn().mockResolvedValue(['Sabtu', 'Minggu']),
  savePoll: vi.fn().mockResolvedValue(undefined),
  updatePollStatus: vi.fn().mockResolvedValue(undefined),
}));

function poll(patch: Partial<Poll>): Poll {
  return {
    id: 'p-1',
    estate_id: 'e-1',
    title: 'Jadwal kerja bakti',
    description_md: null,
    type: 'single_choice',
    max_choices: 1,
    audience_rt_ids: [],
    quorum_percent: 50,
    opens_at: '2026-12-01T00:00:00Z',
    closes_at: '2099-12-31T00:00:00Z',
    results_visibility: 'after_close',
    event_id: null,
    status: 'draft',
    auto_open: true,
    eligible_unit_count: null,
    voting_right_at_open: null,
    close_reason: null,
    cancel_reason: null,
    created_by: 'u-sec',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...patch,
  };
}

function claims(roles: string[], rtScopes: string[] = []) {
  auth.claims = {
    estate_id: 'e-1',
    roles,
    rt_scopes: rtScopes,
    household_id: null,
    household_move_in: null,
    occupied_unit_ids: [],
    owned_unit_ids: [],
    is_household_head: false,
    claims_version: 1,
    aal: 'aal2',
  };
}

describe('AdminVotingPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    claims(['sekretaris']);
  });

  it('offers actions that match each poll status and links finished polls to results', async () => {
    vi.mocked(adminApi.listAdminPolls).mockResolvedValue({
      hasMore: false,
      polls: [
        poll({ id: 'p-draft', title: 'Draf anggaran', status: 'draft' }),
        poll({ id: 'p-open', title: 'Voting terbuka', status: 'open' }),
        poll({ id: 'p-closed', title: 'Voting selesai', status: 'closed' }),
      ],
    });
    renderWithRouter(<AdminVotingPage />);

    const draft = (await screen.findByRole('heading', { name: 'Draf anggaran' })).closest('li')!;
    expect(within(draft).getByRole('button', { name: 'Ubah draf' })).toBeInTheDocument();
    expect(within(draft).getByRole('button', { name: 'Buka voting' })).toBeInTheDocument();
    expect(within(draft).getByRole('button', { name: 'Batalkan voting' })).toBeInTheDocument();
    expect(within(draft).queryByRole('link')).not.toBeInTheDocument();

    const open = screen.getByRole('heading', { name: 'Voting terbuka' }).closest('li')!;
    expect(within(open).getByRole('button', { name: 'Perpanjang batas waktu' })).toBeInTheDocument();
    expect(within(open).getByRole('button', { name: 'Tutup lebih awal' })).toBeInTheDocument();
    expect(within(open).getByRole('link', { name: 'Lihat detail voting' })).toHaveAttribute(
      'href',
      '/voting/p-open',
    );

    const closed = screen.getByRole('heading', { name: 'Voting selesai' }).closest('li')!;
    expect(within(closed).queryByRole('button')).not.toBeInTheDocument();
    expect(within(closed).getByRole('link', { name: 'Lihat detail voting' })).toBeInTheDocument();
  });

  it('requires a reason before cancelling and sends it to the cancel RPC', async () => {
    const user = userEvent.setup();
    vi.mocked(adminApi.listAdminPolls).mockResolvedValue({
      hasMore: false,
      polls: [poll({ status: 'open' })],
    });
    renderWithRouter(<AdminVotingPage />);

    await user.click(await screen.findByRole('button', { name: 'Batalkan voting' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Batalkan voting' }));
    expect(adminApi.updatePollStatus).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText('Alasan'), '  Salah jadwal ');
    await user.click(within(dialog).getByRole('button', { name: 'Batalkan voting' }));
    expect(adminApi.updatePollStatus).toHaveBeenCalledWith('p-1', {
      type: 'cancel',
      reason: 'Salah jadwal',
    });
  });

  it('shows why opening a scheduled draft is unavailable before its start', async () => {
    vi.mocked(adminApi.listAdminPolls).mockResolvedValue({
      hasMore: false,
      polls: [poll({
        status: 'draft',
        auto_open: false,
        opens_at: new Date(Date.now() + 3_600_000).toISOString(),
        closes_at: new Date(Date.now() + 7_200_000).toISOString(),
      })],
    });
    renderWithRouter(<AdminVotingPage />);

    const open = await screen.findByRole('button', { name: 'Buka voting' });
    expect(open).toBeDisabled();
    await expect.poll(() => open).toHaveAccessibleDescription(
      /Dibuka manual.*Tombol Buka voting aktif mulai/,
    );
  });

  it('creates a draft with trimmed options and the selected audience', async () => {
    const user = userEvent.setup();
    vi.mocked(adminApi.listAdminPolls).mockResolvedValue({ hasMore: false, polls: [] });
    renderWithRouter(<AdminVotingPage />);

    const create = await screen.findByRole('button', { name: 'Buat voting' });
    await vi.waitFor(() => expect(create).toBeEnabled());
    await user.click(create);
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText('Judul voting'), 'Jadwal kerja bakti');
    await user.type(within(dialog).getByLabelText('Opsi 1'), ' Sabtu ');
    await user.type(within(dialog).getByLabelText('Opsi 2'), 'Minggu');
    await user.selectOptions(within(dialog).getByLabelText('Peserta voting'), 'rts');
    await user.click(within(dialog).getByRole('checkbox', { name: 'RT 3' }));
    await user.click(within(dialog).getByRole('button', { name: 'Simpan draf' }));

    expect(adminApi.savePoll).toHaveBeenCalledTimes(1);
    expect(vi.mocked(adminApi.savePoll).mock.calls[0]?.[0]).toMatchObject({
      p_title: 'Jadwal kerja bakti',
      p_type: 'single_choice',
      p_options: ['Sabtu', 'Minggu'],
      p_audience_rt_ids: ['rt-3'],
      p_quorum_percent: 50,
      p_max_choices: 1,
    });
  });

  it('blocks a draft with duplicate options and announces the error', async () => {
    const user = userEvent.setup();
    vi.mocked(adminApi.listAdminPolls).mockResolvedValue({ hasMore: false, polls: [] });
    renderWithRouter(<AdminVotingPage />);

    const create = await screen.findByRole('button', { name: 'Buat voting' });
    await vi.waitFor(() => expect(create).toBeEnabled());
    await user.click(create);
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Judul voting'), 'Jadwal kerja bakti');
    await user.type(within(dialog).getByLabelText('Opsi 1'), 'Sabtu');
    await user.type(within(dialog).getByLabelText('Opsi 2'), 'sabtu');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan draf' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Masukkan 2 sampai 10 opsi yang berbeda.',
    );
    expect(adminApi.savePoll).not.toHaveBeenCalled();
  });

  it('explains why an empty draft cannot be saved', async () => {
    const user = userEvent.setup();
    vi.mocked(adminApi.listAdminPolls).mockResolvedValue({ hasMore: false, polls: [] });
    renderWithRouter(<AdminVotingPage />);

    const create = await screen.findByRole('button', { name: 'Buat voting' });
    await vi.waitFor(() => expect(create).toBeEnabled());
    await user.click(create);
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'Simpan draf' }));

    expect(dialog.getByRole('alert')).toHaveTextContent('Judul voting minimal 5 karakter.');
    expect(dialog.getByLabelText('Judul voting')).toHaveFocus();
    expect(adminApi.savePoll).not.toHaveBeenCalled();
  });

  it('lets an RT head create only for their own RT and hides estate-wide controls', async () => {
    const user = userEvent.setup();
    claims(['ketua_rt'], ['rt-1']);
    vi.mocked(adminApi.listAdminPolls).mockResolvedValue({ hasMore: false, polls: [] });
    renderWithRouter(<AdminVotingPage />);

    const create = await screen.findByRole('button', { name: 'Buat voting' });
    await vi.waitFor(() => expect(create).toBeEnabled());
    await user.click(create);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByLabelText('Peserta voting')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: 'RT 1' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('checkbox', { name: 'RT 3' })).not.toBeInTheDocument();
  });

  it('hides the create button for roles that cannot manage polls', async () => {
    claims(['bendahara']);
    vi.mocked(adminApi.listAdminPolls).mockResolvedValue({ hasMore: false, polls: [] });
    renderWithRouter(<AdminVotingPage />);
    expect(await screen.findByText('Belum ada voting dengan status ini.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Buat voting' })).not.toBeInTheDocument();
  });
});
