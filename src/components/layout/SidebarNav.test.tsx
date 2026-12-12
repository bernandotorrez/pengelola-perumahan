import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderWithRouter } from '@/test/renderWithRouter';
import { ADMIN_NAV, canAccessPath, filterNav, findActiveNav, RESIDENT_NAV } from './navigation';
import { SidebarNav } from './SidebarNav';

describe('findActiveNav', () => {
  it('picks the most specific item so parent routes are not also highlighted', () => {
    expect(findActiveNav(ADMIN_NAV, '/admin/tagihan/tarif')?.item.to).toBe('/admin/tagihan/tarif');
    expect(findActiveNav(ADMIN_NAV, '/admin/tagihan')?.item.to).toBe('/admin/tagihan');
    expect(findActiveNav(ADMIN_NAV, '/admin/warga/abc-123')?.item.to).toBe('/admin/warga');
    expect(findActiveNav(ADMIN_NAV, '/admin')?.group.id).toBe('dashboard');
    expect(findActiveNav(RESIDENT_NAV, '/tagihan/riwayat')?.item.to).toBe('/tagihan/riwayat');
  });

  it('keeps Master Data as a parent of Data Warga and Tipe Iuran', () => {
    const master = ADMIN_NAV.find((g) => g.id === 'master');
    expect(master?.items.map((i) => i.to)).toEqual(
      expect.arrayContaining(['/admin/warga', '/admin/iuran', '/admin/kas']),
    );
  });
});

describe('SidebarNav', () => {
  it('opens the group holding the current page and toggles others by hand', async () => {
    renderWithRouter(<SidebarNav groups={ADMIN_NAV} pathname="/admin/iuran" />, {
      path: '/admin/iuran',
    });

    const master = await screen.findByRole('button', { name: 'Master Data' });
    expect(master).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Tipe Iuran' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.queryByRole('link', { name: 'Tagihan IPL' })).not.toBeInTheDocument();

    const finance = screen.getByRole('button', { name: 'Keuangan' });
    expect(finance).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(finance);
    expect(finance).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Tagihan IPL' })).toBeInTheDocument();
  });

  it('renders only icons with accessible names when collapsed', async () => {
    renderWithRouter(<SidebarNav groups={RESIDENT_NAV} pathname="/" collapsed />, { path: '/' });
    expect(await screen.findByRole('link', { name: 'Beranda' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('button', { name: 'Keuangan' })).toBeInTheDocument();
    expect(screen.queryByText('Tagihan Saya')).not.toBeInTheDocument();
  });
});

describe('role-based menu', () => {
  const claims = (roles: string[]) =>
    ({
      estate_id: 'e',
      roles,
      rt_scopes: [],
      household_id: null,
      unit_ids: [],
      occupied_unit_ids: [],
      owned_unit_ids: [],
      aal: 'aal2',
    }) as unknown as Parameters<typeof filterNav>[2];

  const links = (groups: ReturnType<typeof filterNav>) =>
    groups.flatMap((g) => g.items.map((i) => i.to));

  it('shows the treasurer only finance-related admin pages', () => {
    const menu = links(filterNav(ADMIN_NAV, 'admin', claims(['bendahara'])));
    expect(menu).toEqual(
      expect.arrayContaining([
        '/admin/tagihan/tarif',
        '/admin/tagihan/verifikasi',
        '/admin/kas/laporan',
      ]),
    );
    expect(menu).not.toContain('/admin/pengaturan/peran');
    expect(menu).not.toContain('/admin/audit');
    expect(menu).not.toContain('/admin/warga');
  });

  it('gives the super admin every admin page and drops empty groups for others', () => {
    const all = ADMIN_NAV.flatMap((g) => g.items.map((i) => i.to));
    expect(links(filterNav(ADMIN_NAV, 'admin', claims(['super_admin'])))).toEqual(all);
    const security = filterNav(ADMIN_NAV, 'admin', claims(['koordinator_security']));
    expect(security.find((g) => g.id === 'finance')).toBeUndefined();
    expect(security.find((g) => g.id === 'master')?.items.map((i) => i.to)).toEqual([
      '/admin/struktur',
    ]);
  });

  it('hides household-only pages from staff without a household and trims owner-only menus', () => {
    const staff = links(filterNav(RESIDENT_NAV, 'warga', claims(['security'])));
    expect(staff).not.toContain('/tagihan');
    expect(staff).toContain('/darurat');
    const owner = {
      ...claims([]),
      owned_unit_ids: ['u1'],
    } as unknown as Parameters<typeof filterNav>[2];
    expect(links(filterNav(RESIDENT_NAV, 'warga', owner))).toEqual([
      '/',
      '/tagihan',
      '/tagihan/riwayat',
      '/akun',
      '/notifikasi',
    ]);
  });

  it('blocks routes the menu hides', () => {
    const bendahara = claims(['bendahara']);
    expect(canAccessPath('admin', bendahara, '/admin/tagihan/tarif')).toBe(true);
    expect(canAccessPath('admin', bendahara, '/admin/audit')).toBe(false);
    expect(canAccessPath('admin', bendahara, '/admin/warga/some-household-id')).toBe(false);
    expect(canAccessPath('admin', bendahara, '/admin/unknown-page')).toBe(true);
  });
});
