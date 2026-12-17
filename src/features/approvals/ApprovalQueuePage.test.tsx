import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApprovalQueuePage } from './ApprovalQueuePage';
import * as api from './api';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('./api', () => ({
  listPendingApprovals: vi.fn(),
  decideApprovalRequest: vi.fn(async () => undefined),
  cancelApprovalRequest: vi.fn(async () => undefined),
}));

const item = (over: Record<string, unknown> = {}) => ({
  id: 'req-1',
  subject: 'levy_publish',
  title: 'Terbitkan iuran HUT RI',
  detail: '60 rumah, Rp 100.000 per rumah',
  amount: 6_000_000,
  level_done: 0,
  next_approvers: [{ ref: 'ketua_rw', name: 'Ketua Paguyuban' }, { ref: 'custom:w1', name: 'Wakil Ketua' }],
  requested_by_name: 'Pak Hendra Bendahara',
  created_at: '2026-12-29T03:00:00Z',
  can_decide: true,
  mine: false,
  ...over,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ApprovalQueuePage />
    </QueryClientProvider>,
  );
}

describe('ApprovalQueuePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listPendingApprovals).mockResolvedValue([item()] as never);
  });

  it('shows what waits, who asked and who must decide next', async () => {
    renderPage();
    expect(await screen.findByText('Terbitkan iuran HUT RI')).toBeInTheDocument();
    expect(screen.getByText('60 rumah, Rp 100.000 per rumah')).toBeInTheDocument();
    expect(screen.getByText(/Diajukan Pak Hendra Bendahara/)).toBeInTheDocument();
    expect(screen.getByText('Menunggu tingkat 1: Ketua Paguyuban atau Wakil Ketua')).toBeInTheDocument();
  });

  it('approves only after a confirmation', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Setujui Terbitkan iuran HUT RI' }));
    const dialog = await screen.findByRole('dialog');
    expect(api.decideApprovalRequest).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Setujui' }));
    await waitFor(() => expect(api.decideApprovalRequest).toHaveBeenCalledWith('req-1', 'approve'));
  });

  it('rejects with a reason that is required', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Tolak Terbitkan iuran HUT RI' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Tolak permintaan' })).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Alasan penolakan/), 'Terlalu besar');
    await user.click(within(dialog).getByRole('button', { name: 'Tolak permintaan' }));
    await waitFor(() => expect(api.decideApprovalRequest).toHaveBeenCalledWith('req-1', 'reject', 'Terlalu besar'));
  });

  it('offers no decision to someone who is not the next approver, and lets the requester cancel', async () => {
    vi.mocked(api.listPendingApprovals).mockResolvedValue([item({ can_decide: false, mine: true })] as never);
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Terbitkan iuran HUT RI');
    expect(screen.queryByRole('button', { name: /^Setujui/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Anda yang mengajukan/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Batalkan permintaan Terbitkan iuran HUT RI' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Batalkan permintaan' }));
    await waitFor(() => expect(api.cancelApprovalRequest).toHaveBeenCalledWith('req-1'));
  });

  it('says when nothing waits', async () => {
    vi.mocked(api.listPendingApprovals).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('Tidak ada yang menunggu persetujuan')).toBeInTheDocument();
  });
});
