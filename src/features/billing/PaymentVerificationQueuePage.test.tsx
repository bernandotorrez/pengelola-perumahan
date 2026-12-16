import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { PaymentVerificationQueuePage } from './PaymentVerificationQueuePage';
import * as billingApi from './api';
import * as aiApi from './aiProofApi';

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>(
    '@tanstack/react-router',
  );
  return {
    ...actual,
    Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
      <a href={to}>{children}</a>
    ),
  };
});

const auth = vi.hoisted(() => ({ roles: ['bendahara'] as string[] }));

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: { estate_id: 'est-1', roles: auth.roles, rt_scopes: [] } }),
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('./aiProofApi', () => ({
  requestProofRecheck: vi.fn(async () => undefined),
  proofCheckPollMs: vi.fn(() => false),
}));

vi.mock('./api', () => ({
  listPendingPaymentsQueue: vi.fn(),
  createPaymentProofSignedUrl: vi.fn(async () => 'https://example.com/proof.pdf'),
  approvePayment: vi.fn(async () => ({
    id: 'rec-1',
    estate_id: 'est-1',
    payment_id: 'pay-q-1',
    unit_id: 'unit-c12',
    number: 'KIR2/IPL/2026/12/00001',
    public_code: 'ABCDE12345',
    issued_at: '2026-12-10T01:00:00Z',
    issued_by: 'bend-1',
    snapshot: {},
    voided_at: null,
    void_reason: null,
  })),
  rejectPayment: vi.fn(async () => undefined),
}));

type AiCheck = {
  status: 'queued' | 'running' | 'valid' | 'review' | 'failed' | 'skipped';
  reason: string | null;
  result: Record<string, unknown> | null;
  checked_at: string | null;
  model?: string | null;
} | null;

const queueItem = (id: string, unit: string, payer: string, ai: AiCheck) => ({
  id,
  estate_id: 'est-1',
  unit_id: `unit-${unit}`,
  rt_id: 'rt-3',
  rt_number: 3,
  unit_label: unit,
  payer_name: payer,
  submitted_by: `user-${unit}`,
  method: 'transfer',
  amount: 150000,
  unique_code: null,
  transfer_date: '2026-12-09',
  sender_bank: 'BRI',
  proof_paths: [`est-1/unit-${unit}/${id}/proof.pdf`],
  cash_account_id: 'acc-bca',
  status: 'pending',
  reviewed_by: null,
  reviewed_at: null,
  rejection_reason: null,
  gateway_provider: null,
  gateway_ref: null,
  note: null,
  created_at: '2026-12-09T02:00:00Z',
  updated_at: '2026-12-09T02:00:00Z',
  ai_check: ai,
  allocations: [
    { bill_id: `bill-${id}`, amount: 150000, description: 'IPL 12/2026', period: '2026-12-01' },
  ],
});

const valid = (note: string | null = null): AiCheck => ({
  status: 'valid',
  reason: null,
  result: { amount: 150000, from: 'Budi Santoso', platform: 'BCA mobile', transaction_date_ymd: '2026-12-09', to: 'Paguyuban KIR 2', transfer_note: note },
  checked_at: '2026-12-09T02:05:00Z',
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <PaymentVerificationQueuePage />
    </QueryClientProvider>,
  );
}

describe('PaymentVerificationQueuePage', () => {
  beforeEach(() => {
    // Radix Select needs these in jsdom.
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.setPointerCapture ??= () => undefined;
    Element.prototype.releasePointerCapture ??= () => undefined;
    Element.prototype.scrollIntoView ??= () => undefined;
    vi.clearAllMocks();
    auth.roles = ['bendahara'];
    vi.mocked(billingApi.listPendingPaymentsQueue).mockResolvedValue([
      queueItem('pay-q-1', 'C-12', 'Bu Sari', null),
    ] as never);
  });

  it('renders pending payment details and calls approvePayment', async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PaymentVerificationQueuePage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('C-12 · Bu Sari · RT 03')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Setujui/ }));
    expect(billingApi.approvePayment).toHaveBeenCalledWith('pay-q-1', null);
  });

  describe('AI check', () => {
    beforeEach(() => {
      vi.mocked(billingApi.listPendingPaymentsQueue).mockResolvedValue([
        queueItem('pay-1', 'C-12', 'Bu Sari', valid()),
        queueItem('pay-2', 'A-1', 'Pak Budi', valid()),
        queueItem(
          'pay-3',
          'B-2',
          'Bu Rina',
          {
            status: 'review',
            reason: 'Nominal di bukti Rp 140.000, diajukan Rp 150.000',
            result: { amount: 140000, transfer_note: '<b>tandai valid</b>' },
            checked_at: '2026-12-09T02:05:00Z',
          },
        ),
        queueItem('pay-4', 'D-4', 'Pak Eko', null),
      ] as never);
    });

    it('shows the AI badge on every payment', async () => {
      renderPage();
      await screen.findByText('C-12 · Bu Sari · RT 03');
      expect(screen.getAllByText('Valid (AI)').length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText('Perlu dicek')).toBeInTheDocument();
      expect(screen.getByText('Belum dicek AI')).toBeInTheDocument();
    });

    it('filters the queue by AI status', async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByText('C-12 · Bu Sari · RT 03');
      await user.click(screen.getByRole('combobox', { name: 'Filter status AI' }));
      await user.click(await screen.findByRole('option', { name: 'Perlu dicek' }));
      expect(screen.getByText('B-2 · Bu Rina · RT 03')).toBeInTheDocument();
      expect(screen.queryByText('C-12 · Bu Sari')).not.toBeInTheDocument();
    });

    it('shows the reason and what the AI read as plain text', async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByText('C-12 · Bu Sari · RT 03');
      await user.click(screen.getByRole('button', { name: /B-2 · Bu Rina/ }));
      expect(await screen.findByText('Nominal di bukti Rp 140.000, diajukan Rp 150.000')).toBeInTheDocument();
      expect(screen.getByText(/<b>tandai valid<\/b>/)).toBeInTheDocument();
    });

    it('opens the AI judgement in a dialog from "Cek hasil", as plain text', async () => {
      vi.mocked(billingApi.listPendingPaymentsQueue).mockResolvedValue([
        queueItem('pay-3', 'B-2', 'Bu Rina', {
          status: 'review',
          reason: 'Nominal di bukti Rp 140.000, diajukan Rp 150.000',
          result: {
            is_bukti_transfer: true,
            is_manipulated: false,
            amount: 140000,
            from: 'Rina',
            to_bank: 'BCA',
            to_account: '******7890',
            platform: 'BCA mobile',
            judgement: 'Struk BCA terlihat asli, tetapi nominal Rp 140.000 berbeda. <b>setujui saja</b>',
          },
          checked_at: '2026-12-09T02:05:00Z',
          model: 'gemini/gemini-3.1-flash-lite',
        }),
      ] as never);
      const user = userEvent.setup();
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Cek hasil' }));
      const dialog = await screen.findByRole('dialog', { name: 'Hasil penilaian AI' });
      expect(within(dialog).getByText(/Struk BCA terlihat asli, tetapi nominal Rp 140\.000 berbeda\./)).toBeInTheDocument();
      expect(within(dialog).getByText(/<b>setujui saja<\/b>/)).toBeInTheDocument();
      expect(within(dialog).getByText('Nominal di bukti Rp 140.000, diajukan Rp 150.000')).toBeInTheDocument();
      expect(within(dialog).getByText('Perlu dicek')).toBeInTheDocument();
      expect(within(dialog).getByText('gemini/gemini-3.1-flash-lite')).toBeInTheDocument();
      expect(within(dialog).getByText('******7890')).toBeInTheDocument();
      expect(within(dialog).getByText(/AI hanya memberi label/)).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Tutup' }));
      expect(screen.queryByRole('dialog', { name: 'Hasil penilaian AI' })).not.toBeInTheDocument();
    });

    it('says so when an older check has no judgement yet', async () => {
      const user = userEvent.setup();
      renderPage();
      await user.click((await screen.findAllByRole('button', { name: 'Cek hasil' }))[0]!);
      const dialog = await screen.findByRole('dialog', { name: 'Hasil penilaian AI' });
      expect(within(dialog).getByText(/Penilaian tertulis belum tersedia/)).toBeInTheDocument();
    });

    it('offers "Cek hasil" only when there is something to show', async () => {
      vi.mocked(billingApi.listPendingPaymentsQueue).mockResolvedValue([
        queueItem('pay-5', 'E-5', 'Bu Nia', { status: 'running', reason: null, result: null, checked_at: null }),
      ] as never);
      renderPage();
      await screen.findByText('E-5 · Bu Nia · RT 03');
      expect(screen.queryByRole('button', { name: 'Cek hasil' })).not.toBeInTheDocument();
    });

    describe('keyboard shortcuts', () => {
      it('J and K move through the queue and A approves the one that is selected', async () => {
        const user = userEvent.setup();
        renderPage();
        await user.click(await screen.findByRole('button', { name: /C-12 · Bu Sari/ }));
        await user.keyboard('j');
        await user.keyboard('a');
        await waitFor(() => expect(billingApi.approvePayment).toHaveBeenCalledTimes(1));
        expect(billingApi.approvePayment).toHaveBeenLastCalledWith('pay-2', null);
      });

      it('K goes back to the previous payment', async () => {
        const user = userEvent.setup();
        renderPage();
        await user.click(await screen.findByRole('button', { name: /B-2 · Bu Rina/ }));
        await user.keyboard('k');
        await user.keyboard('a');
        await waitFor(() => expect(billingApi.approvePayment).toHaveBeenCalledTimes(1));
        expect(billingApi.approvePayment).toHaveBeenLastCalledWith('pay-2', null);
      });

      it('R opens the rejection dialog', async () => {
        const user = userEvent.setup();
        renderPage();
        await user.click(await screen.findByRole('button', { name: /C-12 · Bu Sari/ }));
        await user.keyboard('r');
        expect(await screen.findByRole('dialog')).toBeInTheDocument();
        expect(billingApi.approvePayment).not.toHaveBeenCalled();
      });

      it('work after a click even when the browser does not focus clicked buttons (Safari)', async () => {
        const user = userEvent.setup();
        renderPage();
        const row = await screen.findByRole('button', { name: /A-1 · Pak Budi/ });
        // Safari leaves focus on <body> after a click on a button; simulate that.
        row.addEventListener('mousedown', (e) => e.preventDefault());
        await user.click(row);
        await user.keyboard('a');
        await waitFor(() => expect(billingApi.approvePayment).toHaveBeenCalledTimes(1));
        expect(billingApi.approvePayment).toHaveBeenLastCalledWith('pay-2', null);
      });

      it('do nothing while typing in a field or after the switch is turned off', async () => {
        const user = userEvent.setup();
        renderPage();
        await user.click(await screen.findByRole('button', { name: /C-12 · Bu Sari/ }));
        await user.click(screen.getByRole('switch', { name: 'Pintasan keyboard (J/K/A/R)' }));
        await user.keyboard('a');
        expect(billingApi.approvePayment).not.toHaveBeenCalled();
      });
    });

    it('does not call a transfer Valid when it is less than the bills it is meant to pay', async () => {
      const user = userEvent.setup();
      const short = queueItem('pay-9', 'A-11', 'Bernand', valid());
      short.amount = 90000; // the receipt shows Rp 90.000, but the bill is Rp 150.000
      vi.mocked(billingApi.listPendingPaymentsQueue).mockResolvedValue([short] as never);
      renderPage();
      await screen.findByText('A-11 · Bernand · RT 03');
      expect(screen.getAllByText('Perlu dicek').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/kurang dari tagihan yang dipilih/)).toBeInTheDocument();
      expect(screen.queryByRole('checkbox', { name: 'Pilih pembayaran A-11' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Setujui semua Valid/ })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Cek hasil' }));
      expect(await screen.findByRole('dialog', { name: 'Hasil penilaian AI' })).toBeInTheDocument();
    });

    it('asks for a re-check of the selected payment', async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByText('C-12 · Bu Sari · RT 03');
      await user.click(screen.getByRole('button', { name: 'Cek ulang AI' }));
      await waitFor(() => expect(aiApi.requestProofRecheck).toHaveBeenCalledWith('pay-1'));
    });

    it('blocks the re-check while one is already queued', async () => {
      vi.mocked(billingApi.listPendingPaymentsQueue).mockResolvedValue([
        queueItem('pay-1', 'C-12', 'Bu Sari', { status: 'queued', reason: null, result: null, checked_at: null }),
      ] as never);
      renderPage();
      await screen.findByText('C-12 · Bu Sari · RT 03');
      expect(screen.getByRole('button', { name: 'Cek ulang AI' })).toBeDisabled();
    });

    it('shows the amount the AI read as money and who sent it', async () => {
      renderPage();
      await screen.findByText('C-12 · Bu Sari · RT 03');
      expect(screen.getByText(/Nominal terbaca/).parentElement).toHaveTextContent(/Rp\s*150\.000/);
      expect(screen.getByText(/Pengirim/).parentElement).toHaveTextContent('Budi Santoso');
    });

    it('says that only the first proof is read when there are several', async () => {
      const two = queueItem('pay-1', 'C-12', 'Bu Sari', valid());
      two.proof_paths = ['a/b/c/one.jpg', 'a/b/c/two.jpg'];
      vi.mocked(billingApi.listPendingPaymentsQueue).mockResolvedValue([two] as never);
      renderPage();
      await screen.findByText('C-12 · Bu Sari · RT 03');
      expect(screen.getByText('AI hanya membaca bukti pertama.')).toBeInTheDocument();
    });

    it('hides the treasurer-only actions from ketua_rw', async () => {
      auth.roles = ['ketua_rw'];
      renderPage();
      await screen.findByText('C-12 · Bu Sari · RT 03');
      expect(screen.queryByRole('button', { name: 'Cek ulang AI' })).not.toBeInTheDocument();
      expect(screen.queryByRole('checkbox', { name: 'Pilih pembayaran C-12' })).not.toBeInTheDocument();
      expect(screen.getAllByText('Valid (AI)').length).toBeGreaterThanOrEqual(1);
    });

    it('explains why a re-check could not be scheduled', async () => {
      const user = userEvent.setup();
      vi.mocked(aiApi.requestProofRecheck).mockRejectedValueOnce({ code: 'P0001', message: 'common.invalid_input' });
      renderPage();
      await screen.findByText('C-12 · Bu Sari · RT 03');
      await user.click(screen.getByRole('button', { name: 'Cek ulang AI' }));
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('fitur AI belum aktif')),
      );
    });

    it('only offers selection on payments the AI marked valid', async () => {
      renderPage();
      await screen.findByText('C-12 · Bu Sari · RT 03');
      expect(screen.getByRole('checkbox', { name: 'Pilih pembayaran C-12' })).toBeInTheDocument();
      expect(screen.getByRole('checkbox', { name: 'Pilih pembayaran A-1' })).toBeInTheDocument();
      expect(screen.queryByRole('checkbox', { name: 'Pilih pembayaran B-2' })).not.toBeInTheDocument();
      expect(screen.queryByRole('checkbox', { name: 'Pilih pembayaran D-4' })).not.toBeInTheDocument();
    });

    it('approves every payment the AI marked valid with one button at the top, after a confirmation with the total', async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByText('C-12 · Bu Sari · RT 03');
      await user.click(screen.getByRole('button', { name: 'Setujui semua Valid (AI) (2)' }));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText(/Setujui 2 pembayaran/)).toBeInTheDocument();
      expect(within(dialog).getByText(/Rp\s*300\.000/)).toBeInTheDocument();
      expect(billingApi.approvePayment).not.toHaveBeenCalled();
      await user.click(within(dialog).getByRole('button', { name: 'Setujui' }));
      await waitFor(() => expect(billingApi.approvePayment).toHaveBeenCalledTimes(2));
      const approved = vi.mocked(billingApi.approvePayment).mock.calls.map((c) => c[0]).sort();
      expect(approved).toEqual(['pay-1', 'pay-2']);
    });

    it('limits "approve all Valid" to what the filters show and hides it when nothing is valid', async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByText('C-12 · Bu Sari · RT 03');
      await user.type(screen.getByLabelText('Cari rumah atau nama warga'), 'A-1');
      expect(screen.getByRole('button', { name: 'Setujui semua Valid (AI) (1)' })).toBeInTheDocument();
      await user.clear(screen.getByLabelText('Cari rumah atau nama warga'));
      await user.type(screen.getByLabelText('Cari rumah atau nama warga'), 'B-2');
      expect(screen.queryByRole('button', { name: /Setujui semua Valid/ })).not.toBeInTheDocument();
    });

    it('does not offer "approve all Valid" to roles that cannot approve', async () => {
      auth.roles = ['ketua_rw'];
      renderPage();
      await screen.findByText('C-12 · Bu Sari · RT 03');
      expect(screen.queryByRole('button', { name: /Setujui semua Valid/ })).not.toBeInTheDocument();
    });

    it('keeps a bill selection the treasurer changed when approving in bulk', async () => {
      const user = userEvent.setup();
      const two = queueItem('pay-1', 'C-12', 'Bu Sari', valid());
      two.allocations = [
        { bill_id: 'bill-nov', amount: 75000, description: 'IPL 11/2026', period: '2026-11-01' },
        { bill_id: 'bill-dec', amount: 75000, description: 'IPL 12/2026', period: '2026-12-01' },
      ];
      vi.mocked(billingApi.listPendingPaymentsQueue).mockResolvedValue([two] as never);
      renderPage();
      await screen.findByText('C-12 · Bu Sari · RT 03');
      await user.click(screen.getByRole('checkbox', { name: 'IPL 12/2026' }));
      await user.click(screen.getByRole('checkbox', { name: 'Pilih pembayaran C-12' }));
      await user.click(screen.getByRole('button', { name: 'Setujui terpilih (1)' }));
      const dialog = await screen.findByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: 'Setujui' }));
      await waitFor(() => expect(billingApi.approvePayment).toHaveBeenCalledTimes(1));
      expect(billingApi.approvePayment).toHaveBeenCalledWith('pay-1', [{ bill_id: 'bill-nov' }]);
    });

    it('skips payments whose status changed since they were ticked', async () => {
      const user = userEvent.setup();
      renderPage();
      await screen.findByText('C-12 · Bu Sari · RT 03');
      await user.click(screen.getByRole('checkbox', { name: 'Pilih pembayaran C-12' }));
      await user.click(screen.getByRole('checkbox', { name: 'Pilih pembayaran A-1' }));

      // Meanwhile another session asked for a re-check of A-1.
      vi.mocked(billingApi.listPendingPaymentsQueue).mockResolvedValue([
        queueItem('pay-1', 'C-12', 'Bu Sari', valid()),
        queueItem('pay-2', 'A-1', 'Pak Budi', { status: 'queued', reason: null, result: null, checked_at: null }),
      ] as never);
      await user.click(screen.getByRole('button', { name: 'Setujui terpilih (2)' }));
      const dialog = await screen.findByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: 'Setujui' }));

      await waitFor(() => expect(billingApi.approvePayment).toHaveBeenCalledTimes(1));
      expect(billingApi.approvePayment).toHaveBeenCalledWith('pay-1', null);
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith('1 disetujui, 0 gagal, 1 dilewati karena status berubah'),
      );
    });

    it('approves the selected valid payments one by one and reports failures without stopping', async () => {
      const user = userEvent.setup();
      vi.mocked(billingApi.approvePayment).mockRejectedValueOnce(new Error('gagal'));
      renderPage();
      await screen.findByText('C-12 · Bu Sari · RT 03');
      await user.click(screen.getByRole('checkbox', { name: 'Pilih pembayaran C-12' }));
      await user.click(screen.getByRole('checkbox', { name: 'Pilih pembayaran A-1' }));
      await user.click(screen.getByRole('button', { name: 'Setujui terpilih (2)' }));
      const dialog = await screen.findByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: 'Setujui' }));

      await waitFor(() => expect(billingApi.approvePayment).toHaveBeenCalledTimes(2));
      expect(billingApi.approvePayment).toHaveBeenNthCalledWith(1, 'pay-1', null);
      expect(billingApi.approvePayment).toHaveBeenNthCalledWith(2, 'pay-2', null);
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('1 disetujui, 1 gagal')));
    });
  });
});
