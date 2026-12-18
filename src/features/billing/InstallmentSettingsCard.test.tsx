import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as finance from '@/features/finance/api';
import { InstallmentSettingsCard } from './InstallmentSettingsCard';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/features/finance/api', () => ({
  getFinanceSettings: vi.fn(),
  updateFinanceSettings: vi.fn(async () => undefined),
}));

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <InstallmentSettingsCard />
    </QueryClientProvider>,
  );
}

describe('InstallmentSettingsCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(finance.getFinanceSettings).mockResolvedValue({
      installments_enabled: false,
      installment_min_amount: 10000,
      installment_max_count: 12,
    } as never);
  });

  it('starts off and saves the switch with the minimum and the most parts', async () => {
    const user = userEvent.setup();
    renderCard();
    const toggle = await screen.findByRole('switch', { name: 'Izinkan warga mencicil IPL' });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: 'Simpan Pengaturan Cicilan' }));
    expect(finance.updateFinanceSettings).toHaveBeenCalledWith({
      installments_enabled: true,
      installment_min_amount: 10000,
      installment_max_count: 12,
    });
  });
});
