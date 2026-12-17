import '@/app/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithRouter } from '@/test/renderWithRouter';
import * as api from './api';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => rpc(...args) },
}));
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    claims: { estate_id: 'e-1', roles: ['super_admin'], aal: 'aal2', claims_version: 1 },
    session: { user: { id: 'u-admin' } },
    refresh: vi.fn(),
  }),
}));

import { RoleManagementPage } from './RoleManagementPage';

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => undefined;
  Element.prototype.scrollIntoView ??= () => undefined;
});

beforeEach(() => {
  rpc.mockClear();
  rpc.mockImplementation(async (name: string) => {
    if (name === 'list_estate_roles') {
      return {
        data: [
          {
            id: 'r-bend',
            name: 'Wakil Bendahara',
            description: null,
            base_roles: ['bendahara'],
            holder_count: 1,
            holders: [],
            created_at: '',
            updated_at: '',
          },
        ],
        error: null,
      };
    }
    if (name === 'get_page_access_overrides') return { data: [], error: null };
    return { data: null, error: null };
  });
  vi.spyOn(api, 'listEstateProfiles').mockResolvedValue([{ id: 'u-sari', full_name: 'Sari' }]);
  vi.spyOn(api, 'listRoleScopes').mockResolvedValue([]);
  vi.spyOn(api, 'listRoleHolders').mockResolvedValue([
    { userId: 'u-budi', name: 'Budi', role: 'ketua_rw', rt: null, viaEstateRoleId: null },
    { userId: 'u-sari', name: 'Sari', role: 'bendahara', rt: null, viaEstateRoleId: 'r-bend' },
    { userId: 'u-adi', name: 'Adi', role: 'ketua_rt', rt: 'RT 02', viaEstateRoleId: null },
  ]);
  vi.spyOn(api, 'listStaffRoles').mockResolvedValue([
    {
      id: 'ur-1',
      role: 'security',
      rt_id: null,
      source_estate_role_id: null,
      rts: null,
    },
    {
      id: 'ur-2',
      role: 'bendahara',
      rt_id: null,
      source_estate_role_id: 'r-bend',
      rts: null,
    },
  ] as Awaited<ReturnType<typeof api.listStaffRoles>>);
});
afterEach(() => vi.restoreAllMocks());

describe('RoleManagementPage', () => {
  it('opens on the existing assignment screen with five tabs', async () => {
    renderWithRouter(<RoleManagementPage />);
    expect(await screen.findByRole('heading', { name: 'Manajemen peran', level: 1 })).toBeInTheDocument();
    const tabs = screen.getByRole('tablist', { name: 'Bagian Peran & Akses' });
    expect(within(tabs).getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Penugasan',
      'Struktur & jabatan',
      'Peran kustom',
      'Akses menu',
      'Matriks bawaan',
    ]);
    expect(within(tabs).getByRole('tab', { name: 'Penugasan' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('region', { name: 'Peran akun terdaftar' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Undang staf non-warga' })).toBeInTheDocument();
  });

  it('shows who holds each role, including the ones that come from a custom role', async () => {
    renderWithRouter(<RoleManagementPage />);
    const card = await screen.findByRole('region', { name: 'Siapa memegang peran apa' });
    const ketua = (await within(card).findByText('Ketua Paguyuban')).closest('li');
    expect(ketua).not.toBeNull();
    expect(within(ketua as HTMLElement).getByText('Budi')).toBeInTheDocument();
    expect(within(card).getByText(/Sari/)).toHaveTextContent('via Wakil Bendahara');
    expect(within(card).getByText(/Adi/)).toHaveTextContent('RT 02');
    expect(within(card).getAllByText('Belum ada yang memegang peran ini.').length).toBeGreaterThan(0);
  });

  it('marks roles managed by a custom role and blocks their direct revoke', async () => {
    const user = userEvent.setup();
    renderWithRouter(<RoleManagementPage />);
    const existing = await screen.findByRole('region', { name: 'Peran akun terdaftar' });
    await user.click(await within(existing).findByRole('combobox', { name: 'Akun' }));
    await user.click(await screen.findByRole('option', { name: 'Sari' }));

    expect(await within(existing).findByText('dari peran kustom: Wakil Bendahara')).toBeInTheDocument();
    const managed = within(existing).getByRole('button', { name: 'Cabut peran Bendahara' });
    expect(managed).toBeDisabled();
    expect(managed).toHaveAccessibleDescription(/diberikan oleh peran kustom/);
    expect(within(existing).getByRole('button', { name: 'Cabut peran Security' })).toBeEnabled();
  });

  it('switches to the custom roles, menu access, and defaults tabs', async () => {
    const user = userEvent.setup();
    renderWithRouter(<RoleManagementPage />);
    await user.click(await screen.findByRole('tab', { name: 'Peran kustom' }));
    expect(await screen.findByText('Wakil Bendahara')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Akses menu' }));
    expect(
      await screen.findByRole('checkbox', { name: 'Bendahara dapat membuka Tarif IPL' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Matriks bawaan' }));
    expect(await screen.findByRole('region', { name: 'Daftar peran bawaan' })).toBeInTheDocument();
  });

  it('renders the default matrix from ADMIN_ACCESS and the role descriptions', async () => {
    const user = userEvent.setup();
    renderWithRouter(<RoleManagementPage />);
    await user.click(await screen.findByRole('tab', { name: 'Matriks bawaan' }));

    const roles = await screen.findByRole('region', { name: 'Daftar peran bawaan' });
    for (const name of [
      'Admin Sistem',
      'Ketua Paguyuban',
      'Ketua RT',
      'Bendahara',
      'Sekretaris',
      'Koordinator Security',
      'Security',
      'Warga',
    ]) {
      expect(within(roles).getByRole('cell', { name })).toBeInTheDocument();
    }

    const finance = screen.getByRole('table', { name: 'Akses bawaan halaman grup Keuangan' });
    const bills = within(finance).getByRole('row', { name: /Tagihan IPL/ });
    const cells = within(bills).getAllByRole('cell');
    // page, super_admin, ketua_rw, ketua_rt, bendahara, sekretaris, koordinator_security
    expect(cells.map((cell) => cell.textContent)).toEqual([
      'Tagihan IPL',
      'Boleh',
      'Boleh',
      'Boleh',
      'Boleh',
      'Tidak',
      'Tidak',
    ]);
    expect(
      screen.getByRole('table', { name: 'Akses bawaan halaman grup Dasbor' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(rpc).not.toHaveBeenCalledWith('set_page_access', expect.anything()));
  });
});
