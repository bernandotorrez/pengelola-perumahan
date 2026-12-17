import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CancelAdvanceBillButton } from './CancelAdvanceBillButton';
import * as billingApi from './api';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('./api', () => ({ cancelAdvanceBill: vi.fn(async () => undefined) }));

const bill = (over: Record<string, unknown> = {}) =>
  ({ id: 'b-1', description: 'IPL 01/2027 (Bayar di Muka)', status: 'unpaid', is_advance: true, ...over }) as never;

function renderButton(b = bill()) {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <CancelAdvanceBillButton bill={b} />
    </QueryClientProvider>,
  );
}

describe('CancelAdvanceBillButton', () => {
  beforeEach(() => vi.clearAllMocks());

  it('asks first, then cancels the advance bill and says it can be added again', async () => {
    const user = userEvent.setup();
    renderButton();
    await user.click(screen.getByRole('button', { name: 'Hapus tagihan IPL 01/2027 (Bayar di Muka)' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/bisa ditambahkan lagi/)).toBeInTheDocument();
    expect(billingApi.cancelAdvanceBill).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Hapus' }));
    await waitFor(() => expect(billingApi.cancelAdvanceBill).toHaveBeenCalledWith('b-1'));
    expect(toast.success).toHaveBeenCalledWith('Tagihan dihapus.');
  });

  it('shows the server error and keeps the bill when it cannot be cancelled', async () => {
    vi.mocked(billingApi.cancelAdvanceBill).mockRejectedValueOnce({ code: 'P0001', message: 'billing.bill_not_payable' });
    const user = userEvent.setup();
    renderButton();
    await user.click(screen.getByRole('button', { name: /Hapus tagihan/ }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Hapus' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });

  it('is offered only for an unpaid advance bill', () => {
    renderButton(bill({ is_advance: false }));
    expect(screen.queryByRole('button', { name: /Hapus tagihan/ })).not.toBeInTheDocument();
  });

  it('is not offered once the bill is waiting for verification', () => {
    renderButton(bill({ status: 'pending_verification' }));
    expect(screen.queryByRole('button', { name: /Hapus tagihan/ })).not.toBeInTheDocument();
  });
});
