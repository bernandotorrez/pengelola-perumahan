import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StructureTab } from './StructureTab';

const mocks = vi.hoisted(() => ({
  apply: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock('./structure', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./structure')>()),
  applyPaguyubanStructure: mocks.apply,
}));
vi.mock('./api', () => ({
  getRoleLabels: vi.fn(async () => ({})),
  setRoleLabels: vi.fn(async () => undefined),
}));
vi.mock('sonner', () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));

function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <StructureTab />
    </QueryClientProvider>,
  );
}

describe('StructureTab', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists the paguyuban board and the roles it will create', () => {
    renderTab();
    expect(screen.getByText('Struktur pengurus paguyuban')).toBeInTheDocument();
    for (const name of ['Wakil Ketua Paguyuban', 'Wakil Bendahara', 'Wakil Sekretaris', 'Seksi Keamanan']) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
    expect(screen.getByText('Nama jabatan')).toBeInTheDocument();
  });

  it('applies the structure and tells the admin what changed', async () => {
    mocks.apply.mockResolvedValue({ renamed: true, created: 4, skipped: 0 });
    renderTab();
    await userEvent.click(screen.getByRole('button', { name: 'Terapkan struktur paguyuban' }));
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledTimes(1));
    expect(mocks.toastSuccess.mock.calls[0]?.[0]).toContain('4 jabatan baru dibuat');
    expect(mocks.toastSuccess.mock.calls[0]?.[0]).toContain('Ketua Paguyuban');
  });

  it('says so when everything already exists', async () => {
    mocks.apply.mockResolvedValue({ renamed: false, created: 0, skipped: 4 });
    renderTab();
    await userEvent.click(screen.getByRole('button', { name: 'Terapkan struktur paguyuban' }));
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith(expect.stringContaining('sudah lengkap')));
  });

  it('shows an error toast when applying fails', async () => {
    mocks.apply.mockRejectedValue(new Error('boom'));
    renderTab();
    await userEvent.click(screen.getByRole('button', { name: 'Terapkan struktur paguyuban' }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1));
  });
});
