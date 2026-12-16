import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAssetsPage } from './AdminAssetsPage';
import * as api from './api';

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return { ...actual, Link: ({ children }: { children: React.ReactNode }) => <a href="#x">{children}</a> };
});
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    session: { user: { id: 'user-1' } },
    claims: { estate_id: 'est-1', roles: ['sekretaris'], rt_scopes: [], aal: 'aal2', claims_version: 1 },
  }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('./AssetEditor', () => ({ AssetEditor: () => null }));
vi.mock('./AssetPresentation', () => ({
  AssetPhotos: () => null,
  AssetFacts: () => null,
}));
vi.mock('./api', () => ({
  listAssetsPage: vi.fn(),
  getAssetCounts: vi.fn(),
  listAssetContacts: vi.fn(async () => []),
  saveAsset: vi.fn(),
}));

const TOTAL = 14;
const asset = (n: number) => ({
  id: `asset-${n}`,
  estate_id: 'est-1',
  name: `Aset ${n}`,
  category: 'Perlengkapan',
  is_active: true,
  is_borrowable: true,
  condition: 'good',
  photo_paths: [],
  pic_user_id: null,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AdminAssetsPage />
    </QueryClientProvider>,
  );
}

describe('AdminAssetsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getAssetCounts).mockResolvedValue({ total: TOTAL, active: 12, borrowable: 9, attention: 2 });
    vi.mocked(api.listAssetsPage).mockImplementation(async (_estate, page, pageSize) => {
      const first = (page - 1) * pageSize + 1;
      const last = Math.min(page * pageSize, TOTAL);
      return {
        rows: Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => asset(first + i)) as never,
        total: TOTAL,
      };
    });
  });

  it('loads one page of ten assets and shows the summary line', async () => {
    renderPage();
    expect(await screen.findByText('Aset 1')).toBeInTheDocument();
    expect(screen.getByText('Aset 10')).toBeInTheDocument();
    expect(screen.queryByText('Aset 11')).not.toBeInTheDocument();
    expect(screen.getByText('Menampilkan 1–10 dari 14')).toBeInTheDocument();
    expect(api.listAssetsPage).toHaveBeenCalledWith('est-1', 1, 10);
  });

  it('shows the cards from the server counts', async () => {
    renderPage();
    await screen.findByText('Aset 1');
    expect(screen.getByText('Total aset').parentElement).toHaveTextContent('14');
    expect(screen.getByText('Tampil di katalog').parentElement).toHaveTextContent('12');
    expect(screen.getByText('Boleh dipinjam warga').parentElement).toHaveTextContent('9');
    expect(screen.getByText('Rusak atau hilang').parentElement).toHaveTextContent('2');
  });

  it('moves to the next page and changes the page size', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Aset 1');
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(await screen.findByText('Aset 11')).toBeInTheDocument();
    expect(api.listAssetsPage).toHaveBeenLastCalledWith('est-1', 2, 10);
    await user.selectOptions(screen.getByLabelText('Per halaman'), '25');
    await waitFor(() => expect(api.listAssetsPage).toHaveBeenLastCalledWith('est-1', 1, 25));
    expect(await screen.findByText('Aset 14')).toBeInTheDocument();
  });

  it('shows the empty state when there are no assets', async () => {
    vi.mocked(api.getAssetCounts).mockResolvedValue({ total: 0, active: 0, borrowable: 0, attention: 0 });
    vi.mocked(api.listAssetsPage).mockResolvedValue({ rows: [], total: 0 });
    renderPage();
    expect(await screen.findByText('Belum ada aset terdaftar.')).toBeInTheDocument();
  });
});
