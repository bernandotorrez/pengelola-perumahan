import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminVendorsPage } from './AdminVendorsPage';
import * as api from './api';

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return {
    ...actual,
    Link: ({ children }: { children: React.ReactNode }) => <a href="#x">{children}</a>,
    useNavigate: () => vi.fn(),
  };
});
vi.mock('@/features/maintenance/access', () => ({
  useOperationsAccess: () => ({ estateId: 'est-1', scope: ['s'], canManageOperations: true }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('./VendorDialog', () => ({ VendorDialog: () => null }));
vi.mock('./api', () => ({
  listVendorsPage: vi.fn(),
  getVendorCounts: vi.fn(),
  saveVendor: vi.fn(),
}));

const TOTAL = 31;
const vendor = (n: number) => ({
  id: `v-${n}`,
  estate_id: 'est-1',
  name: `Vendor ${n}`,
  category: 'cleaning',
  contact_name: 'Pak Budi',
  phone: '6281234567890',
  email: null,
  address: null,
  status: 'active',
  notes: null,
  bank_account_masked: null,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AdminVendorsPage />
    </QueryClientProvider>,
  );
}

describe('AdminVendorsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getVendorCounts).mockResolvedValue({ total: TOTAL, active: 20, inactive: 8, blocked: 3 });
    vi.mocked(api.listVendorsPage).mockImplementation(async (_estate, _filters, page, pageSize) => {
      const first = (page - 1) * pageSize + 1;
      const last = Math.min(page * pageSize, TOTAL);
      return {
        rows: Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => vendor(first + i)) as never,
        total: TOTAL,
      };
    });
  });

  it('loads one page of ten and sends empty filters as no filter', async () => {
    renderPage();
    expect(await screen.findByText('Vendor 1')).toBeInTheDocument();
    expect(screen.getByText('Vendor 10')).toBeInTheDocument();
    expect(screen.queryByText('Vendor 11')).not.toBeInTheDocument();
    expect(screen.getByText('Menampilkan 1–10 dari 31')).toBeInTheDocument();
    expect(api.listVendorsPage).toHaveBeenCalledWith(
      'est-1',
      { search: '', category: undefined, status: undefined },
      1,
      10,
    );
  });

  it('shows the cards from the server counts', async () => {
    renderPage();
    await screen.findByText('Vendor 1');
    expect(screen.getByText('Semua vendor').parentElement).toHaveTextContent('31');
    expect(screen.getByText('Aktif', { selector: 'p' }).parentElement).toHaveTextContent('20');
    expect(screen.getByText('Nonaktif', { selector: 'p' }).parentElement).toHaveTextContent('8');
    expect(screen.getByText('Diblokir', { selector: 'p' }).parentElement).toHaveTextContent('3');
  });

  it('moves to the next page and changes the page size', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Vendor 1');
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(await screen.findByText('Vendor 11')).toBeInTheDocument();
    expect(api.listVendorsPage).toHaveBeenLastCalledWith('est-1', expect.anything(), 2, 10);
    await user.selectOptions(screen.getByLabelText('Per halaman'), '25');
    await waitFor(() => expect(api.listVendorsPage).toHaveBeenLastCalledWith('est-1', expect.anything(), 1, 25));
  });

  it('searches on the server after a short pause and starts again from page 1', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Vendor 1');
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    await screen.findByText('Vendor 11');
    await user.type(screen.getByPlaceholderText('Nama vendor atau kontak'), 'budi');
    await waitFor(
      () =>
        expect(api.listVendorsPage).toHaveBeenLastCalledWith(
          'est-1',
          expect.objectContaining({ search: 'budi' }),
          1,
          10,
        ),
      { timeout: 2000 },
    );
  });

  it('filters by category and status on the server and starts again from page 1', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Vendor 1');
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    await screen.findByText('Vendor 11');
    await user.selectOptions(screen.getByLabelText('Kategori'), 'security');
    await waitFor(() =>
      expect(api.listVendorsPage).toHaveBeenLastCalledWith(
        'est-1',
        expect.objectContaining({ category: 'security' }),
        1,
        10,
      ),
    );
    await user.selectOptions(screen.getByLabelText('Status'), 'blocked');
    await waitFor(() =>
      expect(api.listVendorsPage).toHaveBeenLastCalledWith(
        'est-1',
        expect.objectContaining({ category: 'security', status: 'blocked' }),
        1,
        10,
      ),
    );
  });

  it('says no vendor matches when a filter finds none, and no vendor at all when there are none', async () => {
    vi.mocked(api.listVendorsPage).mockResolvedValue({ rows: [], total: 0 });
    renderPage();
    expect(await screen.findByText('Tidak ada vendor yang cocok dengan penyaring.')).toBeInTheDocument();
  });

  it('says there are no vendors when the estate has none', async () => {
    vi.mocked(api.getVendorCounts).mockResolvedValue({ total: 0, active: 0, inactive: 0, blocked: 0 });
    vi.mocked(api.listVendorsPage).mockResolvedValue({ rows: [], total: 0 });
    renderPage();
    expect(await screen.findByText('Belum ada vendor')).toBeInTheDocument();
  });
});
