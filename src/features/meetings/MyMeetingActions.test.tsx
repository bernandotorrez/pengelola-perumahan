import '@/app/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as api from './api';
import { MyMeetingActions } from './MyMeetingActions';

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    session: { user: { id: 'u-1' } },
    claims: { estate_id: 'e-1', claims_version: 1 },
  }),
}));

afterEach(() => vi.restoreAllMocks());

function renderActions() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MyMeetingActions />
    </QueryClientProvider>,
  );
}

describe('MyMeetingActions', () => {
  it('renders nothing when there are no open follow-ups', async () => {
    const list = vi.spyOn(api, 'listMyMeetingActions').mockResolvedValue([]);
    const { container } = renderActions();
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('lists open follow-ups and marks one as done', async () => {
    const user = userEvent.setup();
    const list = vi
      .spyOn(api, 'listMyMeetingActions')
      .mockResolvedValueOnce([{ id: 'a-1', title: 'Kirim rincian anggaran', due_date: '2026-12-20', event_id: 'm-1' }])
      .mockResolvedValue([]);
    const complete = vi.spyOn(api, 'completeAction').mockResolvedValue(undefined);
    renderActions();

    expect(await screen.findByText('Kirim rincian anggaran')).toBeInTheDocument();
    expect(screen.getByText('20 Des 2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tandai selesai: Kirim rincian anggaran' }));
    await waitFor(() => expect(complete).toHaveBeenCalledWith('a-1', expect.anything()));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText('Kirim rincian anggaran')).not.toBeInTheDocument());
  });
});
