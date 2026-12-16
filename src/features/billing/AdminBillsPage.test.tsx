import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminBillsPage } from './AdminBillsPage';
import * as api from './api';

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return { ...actual, Link: ({ children }: { children: React.ReactNode }) => <a href="#x">{children}</a> };
});
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: { estate_id: 'est-1', roles: ['bendahara'], rt_scopes: [] } }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/features/finance/api', () => ({ listCashAccounts: vi.fn(async () => []) }));
vi.mock('./api', () => ({
  listAdminBillsPage: vi.fn(),
  getBillSummary: vi.fn(),
  listBillItems: vi.fn(async () => []),
  recordCashPayment: vi.fn(),
  cancelBill: vi.fn(),
  decideBillWaiver: vi.fn(),
  requestBillWaiver: vi.fn(),
}));

const TOTAL = 42;
const bill = (n: number) => ({
  id: `bill-${n}`,
  estate_id: 'est-1',
  unit_id: `unit-${n}`,
  unit_label: `U-${n}`,
  rt_number: 3,
  rt_id: 'rt-3',
  block_id: 'blk-1',
  bill_type: 'ipl',
  period: '2026-12-01',
  levy_id: null,
  asset_loan_id: null,
  description: `IPL ${n}`,
  amount: 150000,
  due_date: '2026-12-10',
  status: 'unpaid',
  paid_at: null,
  waived_reason: null,
  waived_by: null,
  waive_approved_by: null,
  cancelled_reason: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AdminBillsPage />
    </QueryClientProvider>,
  );
}

describe('AdminBillsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.setPointerCapture ??= () => undefined;
    Element.prototype.releasePointerCapture ??= () => undefined;
    Element.prototype.scrollIntoView ??= () => undefined;
    vi.mocked(api.getBillSummary).mockResolvedValue({ total: TOTAL, paid: 30, unpaid_amount: 1800000, pending: 4 });
    vi.mocked(api.listAdminBillsPage).mockImplementation(async (_f, page, pageSize) => {
      const first = (page - 1) * pageSize + 1;
      const last = Math.min(page * pageSize, TOTAL);
      return {
        rows: Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => bill(first + i)) as never,
        total: TOTAL,
      };
    });
  });

  it('loads one page of ten and shows the summary line', async () => {
    renderPage();
    expect(await screen.findByText('U-1')).toBeInTheDocument();
    expect(screen.getByText('U-10')).toBeInTheDocument();
    expect(screen.queryByText('U-11')).not.toBeInTheDocument();
    expect(screen.getByText('Menampilkan 1–10 dari 42')).toBeInTheDocument();
    expect(api.listAdminBillsPage).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'all', search: '' }),
      1,
      10,
    );
  });

  it('shows the cards from the server summary, not from the rows on the page', async () => {
    renderPage();
    await screen.findByText('U-1');
    expect(screen.getByText('Total tagihan').parentElement).toHaveTextContent('42');
    expect(screen.getByText('Sudah lunas').parentElement).toHaveTextContent('30');
    expect(screen.getByText('Belum dibayar').parentElement).toHaveTextContent(/1\.800\.000/);
    expect(screen.getByText('Menunggu proses').parentElement).toHaveTextContent('4');
    // The summary follows the status and month filters but not the house search.
    expect(api.getBillSummary).toHaveBeenCalledWith({ status: 'all', period: undefined });
  });

  it('moves between pages and changes the page size', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('U-1');
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(await screen.findByText('U-11')).toBeInTheDocument();
    expect(api.listAdminBillsPage).toHaveBeenLastCalledWith(expect.anything(), 2, 10);
    await user.selectOptions(screen.getByLabelText('Per halaman'), '50');
    await waitFor(() => expect(api.listAdminBillsPage).toHaveBeenLastCalledWith(expect.anything(), 1, 50));
  });

  it('filters by status and month on the server and returns to page 1', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('U-1');
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    await screen.findByText('U-11');
    await user.click(screen.getByRole('combobox', { name: 'Filter status tagihan' }));
    await user.click(await screen.findByRole('option', { name: 'Lunas' }));
    await waitFor(() =>
      expect(api.listAdminBillsPage).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'paid' }), 1, 10),
    );
    fireEvent.change(screen.getByLabelText('Filter bulan periode'), { target: { value: '2026-12' } });
    await waitFor(() =>
      expect(api.listAdminBillsPage).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'paid', period: '2026-12-01' }),
        1,
        10,
      ),
    );
    expect(api.getBillSummary).toHaveBeenLastCalledWith({ status: 'paid', period: '2026-12-01' });
  });

  it('searches the house on the server after a short pause', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('U-1');
    await user.type(screen.getByLabelText('Cari nomor rumah'), 'C-12');
    await waitFor(
      () =>
        expect(api.listAdminBillsPage).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'C-12' }), 1, 10),
      { timeout: 2000 },
    );
  });

  it('loads the breakdown only for the bills on the page', async () => {
    renderPage();
    await screen.findByText('U-1');
    await waitFor(() => expect(api.listBillItems).toHaveBeenCalled());
    const ids = vi.mocked(api.listBillItems).mock.calls.at(-1)?.[0] ?? [];
    expect(ids).toHaveLength(10);
    expect(ids).not.toContain('bill-11');
  });

  it('shows an empty state when nothing matches', async () => {
    vi.mocked(api.listAdminBillsPage).mockResolvedValue({ rows: [], total: 0 });
    renderPage();
    expect(await screen.findByText('Tidak ada tagihan yang cocok')).toBeInTheDocument();
  });
});
