import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as rtApi from '@/features/structure/api';
import { toast } from 'sonner';
import * as directory from './directoryApi';
import * as excel from './exportResidentsExcel';
import { ResidentDirectoryPage } from './ResidentDirectoryPage';

const auth = vi.hoisted(() => ({ roles: ['ketua_rw'] as string[] }));
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: { estate_id: 'est-1', roles: auth.roles, rt_scopes: [] } }),
}));
vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return { ...actual, Link: ({ children }: { children: React.ReactNode }) => <a href="#x">{children}</a> };
});
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock('@/features/structure/api', () => ({ listRts: vi.fn() }));
vi.mock('./exportResidentsExcel', () => ({ downloadResidentsExcel: vi.fn() }));
vi.mock('./directoryApi', () => ({
  EXPORT_CHUNK: 500,
  EXPORT_MAX_CHUNKS: 20,
  listResidentDirectoryPage: vi.fn(),
  getResidentDirectorySummary: vi.fn(),
  listAllResidentDirectory: vi.fn(),
}));

const TOTAL = 37;
const resident = (n: number) => ({
  resident_id: `r-${n}`,
  household_id: `h-${n}`,
  rt_id: 'rt-3',
  rt_number: 3,
  unit_label: `C-${n}`,
  occupancy: 'owner',
  household_status: 'verified',
  full_name: `Warga ${n}`,
  relationship: 'head',
  gender: null,
  residency_status: 'permanent',
  phone: null,
  occupation: null,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ResidentDirectoryPage />
    </QueryClientProvider>,
  );
}

describe('ResidentDirectoryPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.roles = ['ketua_rw'];
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.setPointerCapture ??= () => undefined;
    Element.prototype.releasePointerCapture ??= () => undefined;
    Element.prototype.scrollIntoView ??= () => undefined;
    vi.mocked(rtApi.listRts).mockResolvedValue([
      { id: 'rt-3', estate_id: 'est-1', number: 3, name: null, is_active: true },
      { id: 'rt-4', estate_id: 'est-1', number: 4, name: null, is_active: true },
    ] as never);
    vi.mocked(directory.getResidentDirectorySummary).mockResolvedValue({
      residents: 91,
      households: 30,
      verified: 24,
      pending: 6,
    });
    vi.mocked(directory.listResidentDirectoryPage).mockImplementation(async (_f, page, pageSize) => {
      const first = (page - 1) * pageSize + 1;
      const last = Math.min(page * pageSize, TOTAL);
      return { rows: Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => resident(first + i)), total: TOTAL };
    });
  });

  it('loads one page and shows the summary line', async () => {
    renderPage();
    expect(await screen.findByText('Warga 1')).toBeInTheDocument();
    expect(screen.getByText('Warga 10')).toBeInTheDocument();
    expect(screen.queryByText('Warga 11')).not.toBeInTheDocument();
    expect(screen.getByText('Menampilkan 1–10 dari 37')).toBeInTheDocument();
    expect(directory.listResidentDirectoryPage).toHaveBeenCalledWith(
      expect.objectContaining({ rtId: undefined, status: undefined }),
      1,
      10,
    );
  });

  it('shows the cards from the server summary, not from the rows on the page', async () => {
    renderPage();
    await screen.findByText('Warga 1');
    expect(screen.getByText('Jiwa tercatat').parentElement).toHaveTextContent('91');
    expect(screen.getByText('KK terverifikasi').parentElement).toHaveTextContent('24');
    expect(screen.getByText('Menunggu verifikasi', { selector: 'p' }).parentElement).toHaveTextContent('6');
  });

  it('moves between pages and changes the page size', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Warga 1');
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(await screen.findByText('Warga 11')).toBeInTheDocument();
    expect(directory.listResidentDirectoryPage).toHaveBeenLastCalledWith(expect.anything(), 2, 10);
    await user.selectOptions(screen.getByLabelText('Per halaman'), '25');
    await waitFor(() =>
      expect(directory.listResidentDirectoryPage).toHaveBeenLastCalledWith(expect.anything(), 1, 25),
    );
  });

  it('filters by RT and status on the server and returns to page 1', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Warga 1');
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    await screen.findByText('Warga 11');
    await user.click(screen.getByRole('combobox', { name: 'Filter RT' }));
    await user.click(await screen.findByRole('option', { name: 'RT 04' }));
    await waitFor(() =>
      expect(directory.listResidentDirectoryPage).toHaveBeenLastCalledWith(
        expect.objectContaining({ rtId: 'rt-4' }),
        1,
        10,
      ),
    );
    await user.click(screen.getByRole('combobox', { name: 'Filter status KK' }));
    await user.click(await screen.findByRole('option', { name: 'Terverifikasi' }));
    await waitFor(() =>
      expect(directory.listResidentDirectoryPage).toHaveBeenLastCalledWith(
        expect.objectContaining({ rtId: 'rt-4', status: 'verified' }),
        1,
        10,
      ),
    );
  });

  it('searches on the server after a short pause', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Warga 1');
    await user.type(screen.getByLabelText('Cari nama warga atau nomor rumah'), 'sari');
    await waitFor(
      () =>
        expect(directory.listResidentDirectoryPage).toHaveBeenLastCalledWith(
          expect.objectContaining({ search: 'sari' }),
          1,
          10,
        ),
      { timeout: 2000 },
    );
  });

  it('exports every matching row, not just the page', async () => {
    const user = userEvent.setup();
    vi.mocked(directory.listAllResidentDirectory).mockResolvedValue({
      rows: Array.from({ length: 37 }, (_, i) => resident(i + 1)),
      truncated: false,
    });
    renderPage();
    await screen.findByText('Warga 1');
    await user.click(screen.getByRole('button', { name: 'Ekspor Excel (37)' }));
    await waitFor(() => expect(excel.downloadResidentsExcel).toHaveBeenCalledTimes(1));
    expect(directory.listAllResidentDirectory).toHaveBeenCalledWith(expect.objectContaining({ search: '' }));
    expect(vi.mocked(excel.downloadResidentsExcel).mock.calls[0]?.[0]).toHaveLength(37);
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it('says so when the export was cut short', async () => {
    const user = userEvent.setup();
    vi.mocked(directory.listAllResidentDirectory).mockResolvedValue({
      rows: Array.from({ length: 5 }, (_, i) => resident(i + 1)),
      truncated: true,
    });
    renderPage();
    await screen.findByText('Warga 1');
    await user.click(screen.getByRole('button', { name: /Ekspor Excel/ }));
    await waitFor(() =>
      expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('10.000 baris')),
    );
  });

  it('hides the export button from roles that may not export', async () => {
    auth.roles = ['bendahara'];
    renderPage();
    await screen.findByText('Warga 1');
    expect(screen.queryByRole('button', { name: /Ekspor Excel/ })).not.toBeInTheDocument();
  });

  it('shows an empty state when nothing matches', async () => {
    vi.mocked(directory.listResidentDirectoryPage).mockResolvedValue({ rows: [], total: 0 });
    renderPage();
    expect(await screen.findByText('Belum ada data warga yang cocok')).toBeInTheDocument();
    expect(within(document.body).queryByText(/Menampilkan/)).not.toBeInTheDocument();
  });
});
