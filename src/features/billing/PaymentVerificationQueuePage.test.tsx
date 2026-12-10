import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PaymentVerificationQueuePage } from './PaymentVerificationQueuePage';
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

vi.mock('./api', () => ({
  listPendingPaymentsQueue: vi.fn(async () => [
    {
      id: 'pay-q-1',
      estate_id: 'est-1',
      unit_id: 'unit-c12',
      rt_id: 'rt-3',
      rt_number: 3,
      unit_label: 'C-12',
      payer_name: 'Bu Sari',
      submitted_by: 'user-c12',
      method: 'transfer',
      amount: 150000,
      unique_code: null,
      transfer_date: '2026-12-09',
      sender_bank: 'BRI',
      proof_paths: ['est-1/unit-c12/pay-q-1/proof.pdf'],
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
      allocations: [
        {
          bill_id: 'bill-c12-dec',
          amount: 150000,
          description: 'IPL 12/2026',
          period: '2026-12-01',
        },
      ],
    },
  ]),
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

describe('PaymentVerificationQueuePage', () => {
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
});
