import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VendorBankPanel } from './VendorBankPanel';
import * as api from './api';
import type { Vendor } from './api';

const state = vi.hoisted(() => ({
  claims: { estate_id: 'est-1', roles: ['bendahara'], aal: 'aal2', claims_version: 1 } as Record<string, unknown>,
}));
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: state.claims, session: { user: { id: 'user-1' } } }),
}));
vi.mock('./api', () => ({
  getVendorBank: vi.fn(async () => ({ bank_name: 'BCA', account_number: '1234567890', account_holder: 'CV Taman Asri' })),
  setVendorBank: vi.fn(async () => undefined),
}));

const vendor = { id: 'v-1', estate_id: 'est-1', name: 'CV Taman Asri', bank_account_masked: 'BCA ••••7890' } as Vendor;

function renderPanel(target: Vendor = vendor) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <VendorBankPanel vendor={target} />
    </QueryClientProvider>,
  );
}

describe('VendorBankPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.claims = { estate_id: 'est-1', roles: ['bendahara'], aal: 'aal2', claims_version: 1 };
  });

  it('keeps the full account hidden until the treasurer asks for it', async () => {
    const user = userEvent.setup();
    renderPanel();
    expect(screen.getByTestId('bank-masked')).toHaveTextContent('BCA ••••7890');
    expect(screen.queryByText('1234567890')).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Tampilkan rekening lengkap' }));
    expect(screen.getByText('1234567890')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sembunyikan rekening' }));
    expect(screen.queryByText('1234567890')).not.toBeInTheDocument();
  });

  it('never requests the full account for the secretary, who can only write it', async () => {
    state.claims = { estate_id: 'est-1', roles: ['sekretaris'], aal: 'aal2', claims_version: 1 };
    const user = userEvent.setup();
    renderPanel();
    expect(api.getVendorBank).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Tampilkan rekening lengkap' })).not.toBeInTheDocument();
    expect(screen.getByText(/hanya terlihat oleh bendahara/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ganti rekening' }));
    await user.type(screen.getByLabelText(/^Bank/), 'BNI');
    await user.type(screen.getByLabelText(/Nomor rekening/), '12ab');
    await user.type(screen.getByLabelText(/Nama pemilik rekening/), 'CV Taman Asri');
    await user.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(screen.getByRole('alert')).toHaveTextContent('nomor rekening');
    expect(api.setVendorBank).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText(/Nomor rekening/));
    await user.type(screen.getByLabelText(/Nomor rekening/), '9876-5432 10');
    await user.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(api.setVendorBank).toHaveBeenCalledWith('v-1', {
      bank_name: 'BNI',
      account_number: '9876543210',
      account_holder: 'CV Taman Asri',
    });
  });

  it('hides the account entirely from roles outside finance and without MFA', () => {
    state.claims = { estate_id: 'est-1', roles: ['bendahara'], aal: 'aal1', claims_version: 1 };
    renderPanel();
    expect(api.getVendorBank).not.toHaveBeenCalled();
    expect(screen.getByTestId('bank-masked')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ganti rekening' })).not.toBeInTheDocument();
  });
});
