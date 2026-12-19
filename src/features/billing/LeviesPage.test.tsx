import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LeviesPage } from './LeviesPage';
import * as billingApi from './api';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const levy = (over: Record<string, unknown> = {}) => ({
  id: 'levy-1',
  estate_id: 'est-1',
  name: 'Iuran Perbaikan Gerbang',
  description: 'Penggantian palang otomatis',
  amount: 100000,
  due_date: '2026-12-20',
  audience_rt_ids: null,
  cash_account_id: null,
  status: 'published',
  approval_level: 0,
  approvers: [],
  created_by: 'bend-1',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  ...over,
});

vi.mock('./api', () => ({
  listLevies: vi.fn(),
  createLevyDraft: vi.fn(async () => 'levy-new'),
  updateLevy: vi.fn(async () => undefined),
  publishLevy: vi.fn(async () => 60),
  archiveLevy: vi.fn(async () => undefined),
  countBillableUnits: vi.fn(async () => 60),
  listDestinationCashAccounts: vi.fn(async () => [
    { id: 'acc-ipl', name: 'BCA Iuran Bulanan', type: 'bank', is_payment_destination: true },
    { id: 'acc-levy', name: 'BRI Insidental', type: 'bank', is_payment_destination: true },
  ]),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: () => ({
        order: async () => ({
          data: [
            { id: 'rt-1', number: 1, name: null },
            { id: 'rt-2', number: 2, name: null },
          ],
          error: null,
        }),
      }),
    })),
  },
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <LeviesPage />
    </QueryClientProvider>,
  );
  return client;
}

describe('LeviesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(billingApi.listLevies).mockResolvedValue([
      levy(),
      levy({ id: 'levy-2', name: 'Iuran HUT RI', status: 'draft', amount: 50000, due_date: '2027-08-10' }),
    ] as never);
  });

  it('lists published and draft levies', async () => {
    renderPage();
    expect(await screen.findByText('Iuran Perbaikan Gerbang')).toBeInTheDocument();
    expect(screen.getByText('Iuran HUT RI')).toBeInTheDocument();
    // only a draft can be published, changed or discarded
    expect(screen.getAllByRole('button', { name: /^Terbitkan/ })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /^Ubah/ })).toHaveLength(1);
  });

  it('saves a new levy as a draft and issues no bill', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Iuran Perbaikan Gerbang');
    await user.click(screen.getByRole('button', { name: 'Buat Iuran Insidental' }));
    await user.type(screen.getByLabelText(/Nama iuran/), 'Dana Sosial');
    await user.type(screen.getByLabelText(/Jatuh tempo/), '2026-12-30');
    await user.click(screen.getByRole('button', { name: 'Simpan Draf' }));

    await waitFor(() => expect(billingApi.createLevyDraft).toHaveBeenCalledTimes(1));
    expect(billingApi.createLevyDraft).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Dana Sosial', dueDate: '2026-12-30' }),
    );
    expect(billingApi.publishLevy).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('draf'));
  });

  it('shows how many houses and what total before publishing, and publishes only after confirming', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Terbitkan Iuran HUT RI' }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByText(/60 rumah/)).toBeInTheDocument());
    expect(within(dialog).getByText(/Rp\s*3\.000\.000/)).toBeInTheDocument();
    expect(billingApi.publishLevy).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Terbitkan' }));
    await waitFor(() => expect(billingApi.publishLevy).toHaveBeenCalledWith('levy-2'));
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('60 rumah'));
  });

  it('changes a draft through the same form', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Ubah Iuran HUT RI' }));
    const name = screen.getByLabelText(/Nama iuran/);
    expect(name).toHaveValue('Iuran HUT RI');
    await user.clear(name);
    await user.type(name, 'Iuran HUT RI 2027');
    await user.click(screen.getByRole('button', { name: 'Simpan Draf' }));
    await waitFor(() => expect(billingApi.updateLevy).toHaveBeenCalledTimes(1));
    expect(billingApi.updateLevy).toHaveBeenCalledWith(
      'levy-2',
      expect.objectContaining({ name: 'Iuran HUT RI 2027', amount: 50000 }),
    );
    expect(billingApi.createLevyDraft).not.toHaveBeenCalled();
  });

  it('keeps the account a levy was given when the draft is changed, and shows it on the card', async () => {
    vi.mocked(billingApi.listLevies).mockResolvedValue([
      levy({ id: 'levy-3', name: 'Iuran Panitia', status: 'draft', cash_account_id: 'acc-levy' }),
    ] as never);
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByText('Dibayar ke: BRI Insidental')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ubah Iuran Panitia' }));
    await user.click(screen.getByRole('button', { name: 'Simpan Draf' }));
    await waitFor(() => expect(billingApi.updateLevy).toHaveBeenCalledTimes(1));
    expect(billingApi.updateLevy).toHaveBeenCalledWith(
      'levy-3',
      expect.objectContaining({ cashAccountId: 'acc-levy' }),
    );
  });

  it('leaves a levy without an account of its own, so it follows the estate setting', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Ubah Iuran HUT RI' }));
    await user.click(screen.getByRole('button', { name: 'Simpan Draf' }));
    await waitFor(() => expect(billingApi.updateLevy).toHaveBeenCalledTimes(1));
    expect(billingApi.updateLevy).toHaveBeenCalledWith(
      'levy-2',
      expect.objectContaining({ cashAccountId: '' }),
    );
    expect(screen.queryByText(/^Dibayar ke:/)).toBeNull();
  });

  it('discards a draft only after confirming', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Hapus draf Iuran HUT RI' }));
    const dialog = await screen.findByRole('dialog');
    expect(billingApi.archiveLevy).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Hapus draf' }));
    await waitFor(() => expect(billingApi.archiveLevy).toHaveBeenCalledWith('levy-2'));
  });

  it('shows the current approvers on the submitted card until the final decision', async () => {
    vi.mocked(billingApi.publishLevy).mockResolvedValueOnce(-1);
    const user = userEvent.setup();
    const client = renderPage();
    await user.click(await screen.findByRole('button', { name: 'Terbitkan Iuran HUT RI' }));
    const dialog = await screen.findByRole('dialog');
    const submitted = levy({ id: 'levy-2', name: 'Iuran HUT RI', status: 'draft' });
    vi.mocked(billingApi.listLevies).mockResolvedValue([
      { ...submitted, approval_level: 1, approvers: ['Ana (Sekretaris)', 'Budi (Wakil Ketua)'] },
    ] as never);
    await user.click(within(dialog).getByRole('button', { name: 'Terbitkan' }));
    expect(await screen.findByText(/tingkat 1 dari Ana \(Sekretaris\) atau Budi \(Wakil Ketua\)/)).toBeVisible();
    expect(screen.getByText('Menunggu persetujuan')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^(Terbitkan|Ubah|Hapus draf)/ })).toBeNull();

    vi.mocked(billingApi.listLevies).mockResolvedValue([
      { ...submitted, approval_level: 2, approvers: ['Cici (Ketua Paguyuban)'] },
    ] as never);
    await client.invalidateQueries({ queryKey: ['billing'] });
    expect(await screen.findByText(/tingkat 2 dari Cici/)).toBeVisible();
    expect(screen.queryByText(/tingkat 1 dari Ana/)).toBeNull();

    vi.mocked(billingApi.listLevies).mockResolvedValue([{ ...submitted, status: 'published' }] as never);
    await client.invalidateQueries({ queryKey: ['billing'] });
    expect(await screen.findByText('Tayang')).toBeVisible();
    expect(screen.queryByText('Menunggu persetujuan')).toBeNull();
  });

  it('shows the server error when publishing fails', async () => {
    vi.mocked(billingApi.publishLevy).mockRejectedValueOnce({ code: '42501', message: 'auth.mfa_required' });
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Terbitkan Iuran HUT RI' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Terbitkan' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });
});
