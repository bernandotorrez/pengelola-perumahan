import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderWithRouter } from '@/test/renderWithRouter';
import { ADMIN_NAV, findActiveNav, RESIDENT_NAV } from './navigation';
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
    expect(screen.getByRole('link', { name: 'Tipe Iuran' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('link', { name: 'Tagihan IPL' })).not.toBeInTheDocument();

    const finance = screen.getByRole('button', { name: 'Keuangan' });
    expect(finance).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(finance);
    expect(finance).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Tagihan IPL' })).toBeInTheDocument();
  });

  it('renders only icons with accessible names when collapsed', async () => {
    renderWithRouter(<SidebarNav groups={RESIDENT_NAV} pathname="/" collapsed />, { path: '/' });
    expect(await screen.findByRole('link', { name: 'Beranda' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Keuangan' })).toBeInTheDocument();
    expect(screen.queryByText('Tagihan Saya')).not.toBeInTheDocument();
  });
});
