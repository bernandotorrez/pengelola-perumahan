import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StructurePage } from './StructurePage';
import * as api from './api';

const auth = vi.hoisted(() => ({ roles: ['super_admin'] as string[] }));
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: { estate_id: 'est-1', roles: auth.roles, rt_scopes: [] } }),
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
  moveBlockToRt: vi.fn(),
  createUnit: vi.fn(),
  updateUnit: vi.fn(),
  generateUnitInviteCode: vi.fn(),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <StructurePage />
    </QueryClientProvider>,
  );
}

async function openBlocksTab(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('tab', { name: /^Blok/ }));
}

describe('StructurePage block tab: change RT', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.roles = ['super_admin'];
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.setPointerCapture ??= () => undefined;
    Element.prototype.releasePointerCapture ??= () => undefined;
    Element.prototype.scrollIntoView ??= () => undefined;
    vi.mocked(api.listRts).mockResolvedValue([
      { id: 'rt-1', estate_id: 'est-1', number: 1, name: null, is_active: true },
      { id: 'rt-2', estate_id: 'est-1', number: 2, name: null, is_active: true },
      { id: 'rt-3', estate_id: 'est-1', number: 3, name: null, is_active: false },
    ] as never);
    vi.mocked(api.listBlocks).mockResolvedValue([
      { id: 'blk-a', estate_id: 'est-1', rt_id: 'rt-1', code: 'A', name: null },
    ] as never);
    vi.mocked(api.getUnitCounts).mockResolvedValue({ total: 0, billable: 0 });
    vi.mocked(api.getEstatePlan).mockResolvedValue({
      maxHomes: null,
      unitsCount: 0,
      nextTier: null,
    });
    vi.mocked(api.listUnitsPage).mockResolvedValue({ rows: [], total: 0 });
    vi.mocked(api.moveBlockToRt).mockResolvedValue(10);
  });

  it('moves a block to another active RT after the admin has read what moves along', async () => {
    const user = userEvent.setup();
    renderPage();
    await openBlocksTab(user);
    await user.click(await screen.findByRole('button', { name: 'Ubah RT Blok A' }));
    const dialog = await screen.findByRole('dialog', { name: /Ubah RT Blok A/ });
    expect(
      within(dialog).getByText(
        /tagihan, pembayaran, dan laporan yang sudah ada tetap tercatat di RT lama/i,
      ),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('combobox', { name: /RT baru/ }));
    // only active RTs other than the current one
    expect(screen.queryByRole('option', { name: 'RT 01' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'RT 03' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('option', { name: 'RT 02' }));
    await user.click(within(dialog).getByRole('button', { name: 'Pindahkan' }));

    expect(api.moveBlockToRt).toHaveBeenCalledWith('blk-a', 'rt-2');
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('10 rumah'));
  });

  it('cannot be submitted before an RT is chosen', async () => {
    const user = userEvent.setup();
    renderPage();
    await openBlocksTab(user);
    await user.click(await screen.findByRole('button', { name: 'Ubah RT Blok A' }));
    const dialog = await screen.findByRole('dialog', { name: /Ubah RT Blok A/ });
    expect(within(dialog).getByRole('button', { name: 'Pindahkan' })).toBeDisabled();
  });

  it('shows the server error and keeps the dialog open', async () => {
    vi.mocked(api.moveBlockToRt).mockRejectedValueOnce({ code: 'P0001', message: 'rt.inactive' });
    const user = userEvent.setup();
    renderPage();
    await openBlocksTab(user);
    await user.click(await screen.findByRole('button', { name: 'Ubah RT Blok A' }));
    const dialog = await screen.findByRole('dialog', { name: /Ubah RT Blok A/ });
    await user.click(within(dialog).getByRole('combobox', { name: /RT baru/ }));
    await user.click(await screen.findByRole('option', { name: 'RT 02' }));
    await user.click(within(dialog).getByRole('button', { name: 'Pindahkan' }));
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('RT ini nonaktif'));
    expect(screen.getByRole('dialog', { name: /Ubah RT Blok A/ })).toBeInTheDocument();
  });

  it('is not offered to anyone but the super admin', async () => {
    auth.roles = ['ketua_rw'];
    const user = userEvent.setup();
    renderPage();
    await openBlocksTab(user);
    await screen.findByText('Blok A');
    expect(screen.queryByRole('button', { name: /Ubah RT/ })).not.toBeInTheDocument();
  });
});
