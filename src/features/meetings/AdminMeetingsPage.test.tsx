import '@/app/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventRow } from '@/features/events/api';
import { renderWithRouter } from '@/test/renderWithRouter';
import { AdminMeetingsPage } from './AdminMeetingsPage';
import * as meetingsApi from './api';

const auth = vi.hoisted(() => ({ roles: ['sekretaris'] as string[] }));

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    session: { user: { id: 'u-sec' } },
    claims: {
      estate_id: 'e-1',
      roles: auth.roles,
      rt_scopes: [],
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

const eventsApi = vi.hoisted(() => ({
  getEventTimezone: vi.fn(),
  listEvents: vi.fn(),
  saveEvent: vi.fn(),
  cancelEvent: vi.fn(),
}));
vi.mock('@/features/events/api', () => eventsApi);

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  listMeetingInvitees: vi.fn(),
  listMeetingAttendees: vi.fn(),
  inviteToMeeting: vi.fn(),
  getMinutes: vi.fn(),
  getMeetingActions: vi.fn(),
  saveMinutes: vi.fn(),
  addAction: vi.fn(),
  publishMinutes: vi.fn(),
  listMeetingAttachments: vi.fn(),
}));

vi.mock('./MeetingMinutesPdf', () => ({
  renderMeetingMinutes: vi.fn().mockResolvedValue(new Blob(['pdf'], { type: 'application/pdf' })),
}));

function meeting(patch: Partial<EventRow> = {}): EventRow {
  return {
    id: 'm-1',
    estate_id: 'e-1',
    series_id: null,
    club_id: null,
    kind: 'board_meeting',
    category: 'meeting',
    title: 'Rapat bulanan',
    description_md: null,
    agenda: [{ title: 'Anggaran' }],
    location: 'Balai warga',
    online_url: null,
    start_at: '2099-01-01T03:00:00Z',
    end_at: '2099-01-01T05:00:00Z',
    audience_type: 'all',
    audience_rt_ids: [],
    audience_roles: [],
    poster_path: null,
    capacity: null,
    rsvp_enabled: true,
    status: 'scheduled',
    cancel_reason: null,
    created_by: 'u-sec',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...patch,
  };
}

const candidates = [
  { user_id: 'u-bend', full_name: 'Bu Bendahara', roles: ['bendahara'] },
  { user_id: 'u-sec', full_name: 'Pak Sekretaris', roles: ['sekretaris'] },
] as Awaited<ReturnType<typeof meetingsApi.listMeetingInvitees>>;

beforeEach(() => {
  vi.clearAllMocks();
  auth.roles = ['sekretaris'];
  eventsApi.getEventTimezone.mockResolvedValue('Asia/Jakarta');
  eventsApi.listEvents.mockResolvedValue([meeting()]);
  eventsApi.saveEvent.mockResolvedValue('m-new');
  vi.mocked(meetingsApi.listMeetingInvitees).mockResolvedValue(candidates);
  vi.mocked(meetingsApi.listMeetingAttendees).mockResolvedValue([]);
  vi.mocked(meetingsApi.getMinutes).mockResolvedValue(null);
  vi.mocked(meetingsApi.getMeetingActions).mockResolvedValue([]);
  vi.mocked(meetingsApi.listMeetingAttachments).mockResolvedValue([]);
});

describe('AdminMeetingsPage', () => {
  it('saves a board meeting with RSVP enabled and the agenda as separate points', async () => {
    const user = userEvent.setup();
    renderWithRouter(<AdminMeetingsPage />);

    await user.click(await screen.findByRole('button', { name: 'Jadwalkan rapat' }));
    await user.type(screen.getByLabelText('Judul rapat'), 'Rapat anggaran');
    await user.type(screen.getByLabelText('Agenda (satu poin per baris)'), 'Anggaran 2027{Enter}  Iuran  ');
    await user.type(screen.getByLabelText('Lokasi'), 'Balai warga');
    await user.type(screen.getByLabelText('Mulai'), '2099-02-01T19:00');
    await user.type(screen.getByLabelText('Selesai'), '2099-02-01T21:00');
    await user.click(screen.getByRole('button', { name: 'Simpan' }));

    await waitFor(() => expect(eventsApi.saveEvent).toHaveBeenCalledTimes(1));
    const [estate, id, fields, poster, kind] = eventsApi.saveEvent.mock.calls[0]!;
    expect([estate, id, poster, kind]).toEqual(['e-1', undefined, undefined, 'board_meeting']);
    expect(fields).toMatchObject({
      title: 'Rapat anggaran',
      category: 'meeting',
      agenda: [{ title: 'Anggaran 2027' }, { title: 'Iuran' }],
      location: 'Balai warga',
      online_url: null,
      start_at: '2099-02-01T12:00:00.000Z',
      end_at: '2099-02-01T14:00:00.000Z',
      rsvp_enabled: true,
      audience_type: 'all',
    });
  });

  it('requires a location or an online link', async () => {
    const user = userEvent.setup();
    renderWithRouter(<AdminMeetingsPage />);

    await user.click(await screen.findByRole('button', { name: 'Jadwalkan rapat' }));
    await user.type(screen.getByLabelText('Judul rapat'), 'Rapat anggaran');
    await user.type(screen.getByLabelText('Agenda (satu poin per baris)'), 'Anggaran');
    await user.type(screen.getByLabelText('Mulai'), '2099-02-01T19:00');
    await user.type(screen.getByLabelText('Selesai'), '2099-02-01T21:00');
    await user.click(screen.getByRole('button', { name: 'Simpan' }));

    expect(await screen.findByText('Isi lokasi atau tautan rapat.')).toBeInTheDocument();
    expect(eventsApi.saveEvent).not.toHaveBeenCalled();
  });

  it('hides the schedule button from board members who cannot create meetings', async () => {
    auth.roles = ['bendahara'];
    renderWithRouter(<AdminMeetingsPage />);
    expect(await screen.findByText('Rapat bulanan')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Jadwalkan rapat' })).not.toBeInTheDocument();
  });

  it('invites only people who have not been invited yet', async () => {
    const user = userEvent.setup();
    vi.mocked(meetingsApi.listMeetingAttendees).mockResolvedValue([
      { user_id: 'u-sec', full_name: 'Pak Sekretaris', rsvp: 'yes', attended: false },
    ]);
    vi.mocked(meetingsApi.inviteToMeeting).mockResolvedValue(1);
    renderWithRouter(<AdminMeetingsPage />);

    await user.click(await screen.findByRole('button', { name: 'Kelola Rapat bulanan' }));
    await user.click(await screen.findByText('Undang peserta'));
    const group = await screen.findByRole('group', { name: 'Pilih peserta' });
    expect(within(group).queryByLabelText('Pak Sekretaris')).not.toBeInTheDocument();
    await user.click(within(group).getByLabelText('Bu Bendahara'));
    await user.click(screen.getByRole('button', { name: 'Kirim 1 undangan' }));

    await waitFor(() => expect(meetingsApi.inviteToMeeting).toHaveBeenCalledWith('m-1', ['u-bend']));
    expect(await screen.findByText('1 undangan dikirim.')).toBeInTheDocument();
  });

  it('saves minutes with decisions and attendance, and publishes the PDF after the meeting ended', async () => {
    const user = userEvent.setup();
    eventsApi.listEvents.mockResolvedValue([
      meeting({ start_at: '2020-01-01T03:00:00Z', end_at: '2020-01-01T05:00:00Z' }),
    ]);
    vi.mocked(meetingsApi.listMeetingAttendees).mockResolvedValue([
      { user_id: 'u-bend', full_name: 'Bu Bendahara', rsvp: 'yes', attended: false },
    ]);
    vi.mocked(meetingsApi.getMinutes).mockResolvedValue({
      event_id: 'm-1',
      estate_id: 'e-1',
      summary_md: 'Ringkasan rapat',
      decisions: [{ text: 'Setuju' }],
      published_at: null,
      published_by: null,
      document_id: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-02T00:00:00Z',
    });
    vi.mocked(meetingsApi.saveMinutes).mockResolvedValue(undefined);
    vi.mocked(meetingsApi.publishMinutes).mockResolvedValue(undefined);
    renderWithRouter(<AdminMeetingsPage />);

    await user.click(await screen.findByRole('button', { name: 'Kelola Rapat bulanan' }));
    const summary = await screen.findByLabelText('Ringkasan');
    expect(summary).toHaveValue('Ringkasan rapat');
    await user.click(screen.getByLabelText('Bu Bendahara'));
    await user.type(screen.getByLabelText('Keputusan (satu poin per baris)'), '{Enter}Anggaran disetujui');
    await user.click(screen.getByRole('button', { name: 'Simpan notulen' }));
    await waitFor(() =>
      expect(meetingsApi.saveMinutes).toHaveBeenCalledWith(
        'm-1',
        'Ringkasan rapat',
        ['Setuju', 'Anggaran disetujui'],
        ['u-bend'],
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Terbitkan PDF notulen' }));
    await user.click(screen.getByRole('button', { name: 'Terbitkan PDF notulen' }));
    await waitFor(() => expect(meetingsApi.publishMinutes).toHaveBeenCalledTimes(1));
    const [event, minutes, blob] = vi.mocked(meetingsApi.publishMinutes).mock.calls[0]!;
    expect(event.id).toBe('m-1');
    expect(minutes.updated_at).toBe('2026-12-02T00:00:00Z');
    expect(blob).toBeInstanceOf(Blob);
  });

  it('does not let a non-secretary write minutes', async () => {
    const user = userEvent.setup();
    auth.roles = ['ketua_rw'];
    eventsApi.listEvents.mockResolvedValue([
      meeting({ start_at: '2020-01-01T03:00:00Z', end_at: '2020-01-01T05:00:00Z', created_by: 'u-sec' }),
    ]);
    renderWithRouter(<AdminMeetingsPage />);
    await user.click(await screen.findByRole('button', { name: 'Kelola Rapat bulanan' }));
    expect(await screen.findByText('Peserta rapat')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Simpan notulen' })).not.toBeInTheDocument();
  });
});
