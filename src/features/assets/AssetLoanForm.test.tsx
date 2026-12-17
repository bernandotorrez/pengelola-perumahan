import '@/app/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AssetLoanForm } from './AssetLoanForm';
import type { Asset } from './api';

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    session: { user: { id: 'u-1' } },
    claims: { estate_id: 'est-1', claims_version: 1, aal: 'aal1' },
  }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('./loan-api', () => ({
  listLoanEvents: vi.fn(async () => []),
  requestLoan: vi.fn(),
}));

const asset = { id: 'a-1', estate_id: 'est-1', name: 'Tenda', max_days: 3, total_quantity: 2, rental_fee: 0 } as unknown as Asset;

function renderForm() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AssetLoanForm asset={asset} timezone="Asia/Jakarta" />
    </QueryClientProvider>,
  );
  return {
    from: screen.getByLabelText(/Mulai pinjam/) as HTMLInputElement,
    until: screen.getByLabelText(/Batas pengembalian/) as HTMLInputElement,
  };
}

describe('AssetLoanForm return date', () => {
  beforeEach(() => vi.clearAllMocks());

  it('asks for the start first, then allows a return at most max days later', () => {
    const { from, until } = renderForm();
    expect(until).toBeDisabled();
    expect(until).not.toHaveAttribute('max');
    expect(screen.getByText(/Pilih mulai pinjam dulu\. Maksimal 3 hari/)).toBeInTheDocument();
    fireEvent.change(from, { target: { value: '2037-01-10T08:00' } });
    expect(until).toBeEnabled();
    expect(until).toHaveAttribute('min', '2037-01-10T08:00');
    expect(until).toHaveAttribute('max', '2037-01-13T08:00');
    expect(screen.getByText(/Paling lambat 3 hari setelah mulai pinjam/)).toBeInTheDocument();
  });

  it('pulls a return date that is too late back to the limit', () => {
    const { from, until } = renderForm();
    fireEvent.change(from, { target: { value: '2037-01-10T08:00' } });
    fireEvent.change(until, { target: { value: '2037-01-25T09:00' } });
    expect(until.value).toBe('2037-01-13T08:00');
  });

  it('keeps a valid return date when the start moves earlier, and pulls it back when it moves later', () => {
    const { from, until } = renderForm();
    fireEvent.change(from, { target: { value: '2037-01-10T08:00' } });
    fireEvent.change(until, { target: { value: '2037-01-12T08:00' } });
    fireEvent.change(from, { target: { value: '2037-01-11T08:00' } });
    expect(until.value).toBe('2037-01-12T08:00');
    fireEvent.change(from, { target: { value: '2037-01-12T09:00' } });
    expect(until.value).toBe('');
  });
});
