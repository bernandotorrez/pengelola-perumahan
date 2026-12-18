import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { PayBillsWizardPage } from './PayBillsWizardPage';
import * as billingApi from './api';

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

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    claims: {
      estate_id: 'est-1',
      occupied_unit_ids: ['unit-c12'],
      owned_unit_ids: [],
      roles: ['warga'],
      rt_scopes: [],
    },
  }),
}));

const state = vi.hoisted(() => ({ submitted: false }));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('./api', () => ({
  listMyBillingUnits: vi.fn(async () => [{ id: 'unit-c12', label: 'C-12', rt_id: 'rt-3' }]),
  listUnitBills: vi.fn(async () => [
    {
      id: 'bill-1',
      estate_id: 'est-1',
      unit_id: 'unit-c12',
      rt_id: 'rt-3',
      block_id: 'blk-c',
      bill_type: 'ipl',
      period: '2026-12-01',
      levy_id: null,
      asset_loan_id: null,
      description: 'IPL 12/2026',
      amount: 150000,
      due_date: '2026-12-10',
      status: state.submitted ? 'pending_verification' : 'unpaid',
      paid_at: null,
      waived_reason: null,
      waived_by: null,
      waive_approved_by: null,
      cancelled_reason: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
  ]),
  listDestinationCashAccounts: vi.fn(async () => [
    {
      id: 'acc-bca',
      name: 'BCA Perumahan KIR 2',
      type: 'bank',
      bank_name: 'BCA',
      account_number: '7410889900',
      account_holder: 'Paguyuban KIR 2',
      is_payment_destination: true,
    },
  ]),
  getPaymentSettings: vi.fn(async () => ({
    default_payment_cash_account_id: 'acc-bca',
    unique_code_enabled: false,
    ipl_due_day: 10,
  })),
  createAdvanceBills: vi.fn(async () => []),
  uploadPaymentProof: vi.fn(async () => 'est-1/unit-c12/pay-1/proof.pdf'),
  submitPayment: vi.fn(async () => {
    state.submitted = true;
    return 'pay-1';
  }),
}));

describe('PayBillsWizardPage', () => {
  beforeEach(() => {
    state.submitted = false;
    vi.mocked(toast.success).mockClear();
  });

  it('completes 3-step elderly-friendly transfer submission', async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PayBillsWizardPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('IPL 12/2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lanjut ke Info Transfer' }));

    expect(await screen.findByText('7410889900')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Saya Sudah Transfer' }));

    const fileInput = screen.getByLabelText('Pilih file');
    const pdfFile = new File(['%PDF-1.4'], 'bukti.pdf', { type: 'application/pdf' });
    await user.upload(fileInput, pdfFile);

    await user.click(screen.getByRole('button', { name: 'Kirim Bukti Pembayaran' }));
    expect(await screen.findByText('Terima Kasih!')).toBeInTheDocument();
    expect(billingApi.submitPayment).toHaveBeenCalled();
  });

  it('shows the amount that was sent even after the bills move to pending verification', async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PayBillsWizardPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('IPL 12/2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lanjut ke Info Transfer' }));
    expect(await screen.findByText('7410889900')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Saya Sudah Transfer' }));
    await user.upload(
      screen.getByLabelText('Pilih file'),
      new File(['%PDF-1.4'], 'bukti.pdf', { type: 'application/pdf' }),
    );
    await user.click(screen.getByRole('button', { name: 'Kirim Bukti Pembayaran' }));

    const thanks = await screen.findByText('Terima Kasih!');
    expect(thanks.parentElement).toHaveTextContent(/Bukti transfer sebesar\s*Rp\s*150\.000/);
  });

  it('fixes the transfer amount to the selected bills so the resident cannot declare a different one', async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PayBillsWizardPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('IPL 12/2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lanjut ke Info Transfer' }));
    expect(await screen.findByText('7410889900')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Saya Sudah Transfer' }));

    const amount = screen.getByLabelText(/Nominal yang ditransfer/);
    expect(amount).toHaveAttribute('readonly');
    expect((amount as HTMLInputElement).value).toMatch(/150\.000/);
    await user.type(amount, '9');
    expect((amount as HTMLInputElement).value).toMatch(/150\.000$/);

    await user.upload(
      screen.getByLabelText('Pilih file'),
      new File(['%PDF-1.4'], 'bukti.pdf', { type: 'application/pdf' }),
    );
    await user.click(screen.getByRole('button', { name: 'Kirim Bukti Pembayaran' }));
    await screen.findByText('Terima Kasih!');
    expect(billingApi.submitPayment).toHaveBeenCalledWith(expect.objectContaining({ amount: 150000 }));
  });

  it('lets the resident remove an advance bill they added but have not paid', async () => {
    vi.mocked(billingApi.listUnitBills).mockResolvedValueOnce([
      {
        id: 'bill-adv',
        estate_id: 'est-1',
        unit_id: 'unit-c12',
        bill_type: 'ipl',
        period: '2027-01-01',
        description: 'IPL 01/2027 (Bayar di Muka)',
        amount: 150000,
        due_date: '2027-01-10',
        status: 'unpaid',
        is_advance: true,
      },
    ] as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PayBillsWizardPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('IPL 01/2027 (Bayar di Muka)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hapus tagihan IPL 01/2027 (Bayar di Muka)' })).toBeInTheDocument();
  });

  it('explains when no advance bill was needed', async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PayBillsWizardPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('IPL 12/2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Tambahkan Tagihan/ }));
    expect(toast.success).toHaveBeenCalledWith(
      expect.stringContaining('Tidak ada tagihan bulan mendatang yang perlu dibuat'),
    );
  });

  it('does not offer installments while the estate keeps them off', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PayBillsWizardPage />
      </QueryClientProvider>,
    );
    expect(await screen.findByText('IPL 12/2026')).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Cicilan fleksibel/ })).not.toBeInTheDocument();
  });

  it('sends only the chosen part of the bill with its plan when installments are on', async () => {
    vi.mocked(billingApi.getPaymentSettings).mockResolvedValue({
      default_payment_cash_account_id: 'acc-bca',
      unique_code_enabled: false,
      ipl_due_day: 10,
      installments_enabled: true,
      installment_min_amount: 10000,
      installment_max_count: 12,
    } as never);
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PayBillsWizardPage />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('IPL 12/2026')).toBeInTheDocument();
    await user.click(await screen.findByRole('radio', { name: /Cicilan fleksibel/ }));
    await user.type(screen.getByRole('textbox'), '50000');
    expect(screen.getByText('Setelah ini sisa Rp 100.000')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Lanjut ke Info Transfer' }));
    expect(await screen.findByText('7410889900')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Saya Sudah Transfer' }));
    await user.upload(
      screen.getByLabelText('Pilih file'),
      new File(['%PDF-1.4'], 'bukti.pdf', { type: 'application/pdf' }),
    );
    await user.click(screen.getByRole('button', { name: 'Kirim Bukti Pembayaran' }));
    await screen.findByText('Terima Kasih!');
    expect(billingApi.submitPayment).toHaveBeenLastCalledWith(
      expect.objectContaining({
        amount: 50000,
        allocations: [{ billId: 'bill-1', amount: 50000 }],
        plan: { mode: 'flexible', count: undefined },
      }),
    );
  });

  it('blocks the next step while the installment is below the minimum', async () => {
    vi.mocked(billingApi.getPaymentSettings).mockResolvedValue({
      default_payment_cash_account_id: 'acc-bca',
      unique_code_enabled: false,
      ipl_due_day: 10,
      installments_enabled: true,
      installment_min_amount: 10000,
      installment_max_count: 12,
    } as never);
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PayBillsWizardPage />
      </QueryClientProvider>,
    );
    await user.click(await screen.findByRole('radio', { name: /Cicilan fleksibel/ }));
    await user.type(screen.getByRole('textbox'), '5000');
    expect(screen.getByRole('button', { name: 'Lanjut ke Info Transfer' })).toBeDisabled();
  });
});
