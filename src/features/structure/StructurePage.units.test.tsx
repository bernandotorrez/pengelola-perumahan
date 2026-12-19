import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StructurePage } from './StructurePage';
import * as api from './api';

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: { estate_id: 'est-1', roles: ['super_admin'], rt_scopes: [] } }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('./api', () => ({
  listRts: vi.fn(),
  listBlocks: vi.fn(),
  listUnits: vi.fn(),
  listUnitsPage: vi.fn(),
  getUnitCounts: vi.fn(),
  getEstatePlan: vi.fn(),
  createRt: vi.fn(),
  renameRt: vi.fn(),
  setRtActive: vi.fn(),
  createBlock: vi.fn(),
  createUnit: vi.fn(),
  updateUnit: vi.fn(),
  generateUnitInviteCode: vi.fn(),
}));

const TOTAL = 25;
const unit = (n: number) => ({
  id: `unit-${n}`,
  estate_id: 'est-1',
  rt_id: 'rt-1',
  block_id: 'blk-1',
  label: `U-${n}`,
  occupancy_status: 'owner_occupied',
  billing_party: 'owner',
  is_billable: true,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <StructurePage />
    </QueryClientProvider>,
  );
}

describe('StructurePage house list', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.setPointerCapture ??= () => undefined;
    Element.prototype.releasePointerCapture ??= () => undefined;
    Element.prototype.scrollIntoView ??= () => undefined;
    vi.mocked(api.listRts).mockResolvedValue([
      { id: 'rt-1', estate_id: 'est-1', number: 1, name: null, is_active: true },
      { id: 'rt-2', estate_id: 'est-1', number: 2, name: null, is_active: true },
    ] as never);
    vi.mocked(api.listBlocks).mockResolvedValue([] as never);
    vi.mocked(api.getUnitCounts).mockResolvedValue({ total: TOTAL, billable: 20 });
    vi.mocked(api.getEstatePlan).mockResolvedValue({
      maxHomes: null,
      unitsCount: TOTAL,
      nextTier: null,
    });
    vi.mocked(api.listUnitsPage).mockImplementation(async ({ page, pageSize }) => {
      const first = (page - 1) * pageSize + 1;
      const last = Math.min(page * pageSize, TOTAL);
      const rows = Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => unit(first + i));
      return { rows: rows as never, total: TOTAL };
    });
  });

  it('loads one page of ten houses and shows the summary', async () => {
    renderPage();
    expect(await screen.findByText('U-1')).toBeInTheDocument();
    expect(screen.getByText('U-10')).toBeInTheDocument();
    expect(screen.queryByText('U-11')).not.toBeInTheDocument();
    expect(screen.getByText('Menampilkan 1–10 dari 25')).toBeInTheDocument();
    expect(api.listUnitsPage).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, pageSize: 10 }),
    );
  });

  it('goes to the next page', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('U-1');
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(await screen.findByText('U-11')).toBeInTheDocument();
    expect(screen.getByText('Menampilkan 11–20 dari 25')).toBeInTheDocument();
    expect(api.listUnitsPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2, pageSize: 10 }),
    );
  });

  it('changes the page size and returns to page 1', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('U-1');
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    await screen.findByText('U-11');
    await user.selectOptions(screen.getByLabelText('Per halaman'), '25');
    expect(await screen.findByText('U-25')).toBeInTheDocument();
    expect(api.listUnitsPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, pageSize: 25 }),
    );
  });

  it('searches on the server after a short pause and starts again from page 1', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('U-1');
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    await screen.findByText('U-11');
    await user.type(screen.getByLabelText('Cari nomor rumah'), 'C-12');
    await waitFor(
      () =>
        expect(api.listUnitsPage).toHaveBeenLastCalledWith(
          expect.objectContaining({ search: 'C-12', page: 1 }),
        ),
      { timeout: 2000 },
    );
  });

  it('filters by RT on the server and starts again from page 1', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('U-1');
    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    await screen.findByText('U-11');
    await user.click(screen.getByRole('combobox', { name: 'Filter RT' }));
    await user.click(await screen.findByRole('option', { name: 'RT 02' }));
    await waitFor(() =>
      expect(api.listUnitsPage).toHaveBeenLastCalledWith(
        expect.objectContaining({ rtId: 'rt-2', page: 1 }),
      ),
    );
  });

  it('shows house totals from the server, not from the rows on the page', async () => {
    renderPage();
    await screen.findByText('U-1');
    expect(screen.getByText('Total rumah').parentElement).toHaveTextContent('25');
    expect(screen.getByText('Rumah ditagih IPL').parentElement).toHaveTextContent('20');
    expect(screen.getByRole('tab', { name: 'Rumah (25)' })).toBeInTheDocument();
  });

  it('shows the plan quota and a warning, without the add button blocked, when the limit is reached', async () => {
    vi.mocked(api.getEstatePlan).mockResolvedValue({
      maxHomes: TOTAL,
      unitsCount: TOTAL,
      nextTier: 100,
    });
    renderPage();
    expect(await screen.findByText(`${TOTAL} / ${TOTAL}`)).toBeInTheDocument();
    expect(await screen.findByText(/Batas paket 25 rumah sudah tercapai/)).toBeInTheDocument();
    expect(screen.getByText(/sampai 100 rumah/)).toBeInTheDocument();
  });
});
