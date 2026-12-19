import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CommunityEventForm } from './CommunityEventForm';
import * as eventApi from './api';

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  saveEvent: vi.fn(async () => 'event-1'),
  saveSeries: vi.fn(async () => undefined),
}));

const clubs = [{ id: 'club-1', name: 'Klub Bulu Tangkis' }];

function renderForm(props: Partial<React.ComponentProps<typeof CommunityEventForm>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onSuccess = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <CommunityEventForm
        estate="est-1"
        timezone="Asia/Jakarta"
        rts={[{ id: 'rt-1', number: 1 }]}
        clubs={clubs}
        mayTargetAll
        onSuccess={onSuccess}
        onClose={vi.fn()}
        {...props}
      />
    </QueryClientProvider>,
  );
  return { onSuccess };
}

describe('CommunityEventForm clubs', () => {
  beforeEach(() => vi.clearAllMocks());

  it('posts an activity to a club, which is what notifies its members', async () => {
    const user = userEvent.setup();
    const { onSuccess } = renderForm();
    await user.selectOptions(screen.getByLabelText('Audiens'), 'club:club-1');
    await user.type(screen.getByLabelText('Judul kegiatan'), 'Latihan bersama');
    await user.type(screen.getByLabelText('Mulai'), '2099-03-07T16:00');
    await user.type(screen.getByLabelText('Selesai'), '2099-03-07T18:00');
    // choosing a club makes it a sports activity unless changed
    expect(screen.getByLabelText('Kategori')).toHaveValue('sports');
    await user.click(screen.getByRole('button', { name: 'Simpan' }));

    await waitFor(() => expect(eventApi.saveEvent).toHaveBeenCalledTimes(1));
    expect(vi.mocked(eventApi.saveEvent).mock.calls[0]?.[2]).toMatchObject({
      club_id: 'club-1',
      audience_type: 'all',
      audience_rt_ids: [],
      category: 'sports',
    });
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  });

  it('sends no club for an ordinary activity', async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByLabelText('Judul kegiatan'), 'Kerja bakti');
    await user.type(screen.getByLabelText('Mulai'), '2099-03-07T08:00');
    await user.type(screen.getByLabelText('Selesai'), '2099-03-07T10:00');
    await user.click(screen.getByRole('button', { name: 'Simpan' }));
    await waitFor(() => expect(eventApi.saveEvent).toHaveBeenCalledTimes(1));
    expect(vi.mocked(eventApi.saveEvent).mock.calls[0]?.[2]).not.toHaveProperty('club_id');
  });

  it('keeps the club of an existing activity and does not send it again', async () => {
    const user = userEvent.setup();
    renderForm({
      event: {
        id: 'event-9',
        estate_id: 'est-1',
        series_id: null,
        club_id: 'club-1',
        kind: 'community_activity',
        category: 'sports',
        title: 'Latihan bersama',
        description_md: null,
        agenda: [],
        location: null,
        online_url: null,
        start_at: '2099-03-07T09:00:00Z',
        end_at: '2099-03-07T11:00:00Z',
        audience_type: 'all',
        audience_rt_ids: [],
        audience_roles: [],
        poster_path: null,
        capacity: null,
        rsvp_enabled: false,
        status: 'scheduled',
        cancel_reason: null,
        created_by: null,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
    });
    expect(screen.getByLabelText('Audiens')).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Simpan' }));
    await waitFor(() => expect(eventApi.saveEvent).toHaveBeenCalledTimes(1));
    expect(vi.mocked(eventApi.saveEvent).mock.calls[0]?.[2]).not.toHaveProperty('club_id');
  });
});
