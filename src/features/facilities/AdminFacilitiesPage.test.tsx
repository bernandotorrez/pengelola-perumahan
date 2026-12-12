import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminFacilitiesPage } from './AdminFacilitiesPage';
import * as api from './api';

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return {
    ...actual,
    Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
  };
});

const auth = vi.hoisted(() => ({
  claims: { estate_id: 'est-1', roles: ['sekretaris'], aal: 'aal2', claims_version: 1 } as Record<string, unknown>,
}));
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: auth.claims, session: { user: { id: 'user-1' } } }),
}));

vi.mock('./api', () => ({
  listFacilities: vi.fn(async () => [
    {
      id: 'f-1', estate_id: 'est-1', name: 'Taman Utama', type: 'park', block_id: null,
      location_text: 'Dekat gerbang', condition: 'good', photo_paths: [], notes: null, is_active: true,
    },
    {
      id: 'f-2', estate_id: 'est-1', name: 'Lampu Jalan Blok C', type: 'street_light', block_id: 'b-1',
      location_text: null, condition: 'broken', photo_paths: ['a', 'b'], notes: null, is_active: true,
    },
    {
      id: 'f-3', estate_id: 'est-1', name: 'Pos Lama', type: 'security_post', block_id: null,
      location_text: null, condition: 'needs_attention', photo_paths: [], notes: null, is_active: false,
    },
  ]),
  listFacilityBlocks: vi.fn(async () => [{ id: 'b-1', code: 'C' }]),
  saveFacility: vi.fn(async () => undefined),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AdminFacilitiesPage />
    </QueryClientProvider>,
  );
}

describe('AdminFacilitiesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.claims = { estate_id: 'est-1', roles: ['sekretaris'], aal: 'aal2', claims_version: 1 };
  });

  it('lists active facilities with condition and block, hiding inactive ones by default', async () => {
    renderPage();
    expect(await screen.findByText('Taman Utama')).toBeInTheDocument();
    expect(screen.getByText('Lampu Jalan Blok C')).toBeInTheDocument();
    expect(screen.queryByText('Pos Lama')).not.toBeInTheDocument();
    const row = screen.getByText('Lampu Jalan Blok C').closest('tr');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText('Rusak')).toBeInTheDocument();
    expect(within(row as HTMLElement).getByText('Blok C')).toBeInTheDocument();

    await userEvent.setup().click(screen.getByLabelText('Tampilkan yang nonaktif'));
    expect(screen.getByText('Pos Lama')).toBeInTheDocument();
  });

  it('filters by condition', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Taman Utama');
    await user.selectOptions(screen.getByLabelText(/Kondisi/), 'broken');
    expect(screen.queryByText('Taman Utama')).not.toBeInTheDocument();
    expect(screen.getByText('Lampu Jalan Blok C')).toBeInTheDocument();
  });

  it('lets the secretary create a facility and validates the name', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: /Tambah fasilitas/ }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    expect(within(dialog).getByText('Nama fasilitas wajib diisi.')).toBeInTheDocument();
    expect(api.saveFacility).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText(/Nama fasilitas/), 'Gerbang Timur');
    await user.selectOptions(within(dialog).getByLabelText(/Jenis/), 'gate');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    expect(api.saveFacility).toHaveBeenCalledWith(
      'est-1',
      null,
      expect.objectContaining({ name: 'Gerbang Timur', type: 'gate', condition: 'good', is_active: true }),
      [],
    );
  });

  it('hides write actions without MFA', async () => {
    auth.claims = { estate_id: 'est-1', roles: ['sekretaris'], aal: 'aal1', claims_version: 1 };
    renderPage();
    await screen.findByText('Taman Utama');
    expect(screen.queryByRole('button', { name: /Tambah fasilitas/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ubah fasilitas/ })).not.toBeInTheDocument();
  });
});
