import '@/app/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

import { PageAccessTab } from './PageAccessTab';

type Deny = { role: string; path: string };
let denies: Deny[] = [];
let setError: { code: string; message: string } | null = null;

beforeEach(() => {
  rpc.mockClear();
  denies = [];
  setError = null;
  rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
    if (name === 'get_page_access_overrides') return { data: [...denies], error: null };
    if (name === 'set_page_access') {
      if (setError) return { data: null, error: setError };
      denies = denies.filter((deny) => !(deny.role === args.p_role && deny.path === args.p_path));
      if (args.p_allowed === false) denies.push({ role: String(args.p_role), path: String(args.p_path) });
      return { data: null, error: null };
    }
    if (name === 'reset_page_access') {
      const before = denies.length;
      denies = args.p_role ? denies.filter((deny) => deny.role !== args.p_role) : [];
      return { data: before - denies.length, error: null };
    }
    return { data: null, error: null };
  });
});

function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PageAccessTab />
    </QueryClientProvider>,
  );
}

describe('PageAccessTab', () => {
  it('explains that this only hides menus and keeps Admin Sistem locked as always full', async () => {
    renderTab();
    expect(await screen.findByText('Ini hanya menyembunyikan menu dan halaman')).toBeInTheDocument();
    expect(screen.getByText(/bukan oleh pengaturan ini/)).toBeInTheDocument();
    expect(await screen.findByText(/Selalu penuh/)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Admin Sistem dapat membuka/ })).toBeNull();
  });

  it('tells the admin how to give a role access it does not have, and why a cell is greyed out', async () => {
    renderTab();
    expect(await screen.findByText('Ingin peran lain bisa membuka halaman yang kotaknya redup?')).toBeInTheDocument();
    expect(screen.getByText(/buat peran kustom di tab Peran Kustom/)).toBeInTheDocument();
    expect(screen.getByText(/agar seorang pengurus dapat mengatur Tarif IPL/)).toBeInTheDocument();
    expect(await screen.findByText(/Cara membaca: kotak bercentang/)).toBeInTheDocument();

    const locked = await screen.findByRole('checkbox', { name: 'Sekretaris dapat membuka Tarif IPL' });
    expect(locked.closest('[title]')).toHaveAttribute(
      'title',
      expect.stringContaining('Sekretaris tidak berhak atas Tarif IPL (aturan sistem)'),
    );
    const allowed = screen.getByRole('checkbox', { name: 'Bendahara dapat membuka Tarif IPL' });
    expect(allowed.closest('[title]')).toBeNull();
  });

  it('enables only default-allowed cells and omits protected and super_admin-only pages', async () => {
    renderTab();
    const allowed = await screen.findByRole('checkbox', { name: 'Bendahara dapat membuka Tarif IPL' });
    expect(allowed).toBeEnabled();
    expect(allowed).toBeChecked();
    const notDefault = screen.getByRole('checkbox', { name: 'Sekretaris dapat membuka Tarif IPL' });
    expect(notDefault).toBeDisabled();
    expect(notDefault).not.toBeChecked();

    expect(screen.queryByRole('checkbox', { name: /dapat membuka Dasbor/ })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /dapat membuka Peran & Akses/ })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /dapat membuka Pengaturan Perumahan/ })).toBeNull();
    // 5 roles for every configurable page row.
    expect(screen.getAllByRole('checkbox').length % 5).toBe(0);
  });

  it('groups pages by menu group in tables named after the group', async () => {
    renderTab();
    const finance = await screen.findByRole('table', { name: 'Akses halaman grup Keuangan' });
    expect(within(finance).getByText('Tagihan IPL')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Akses halaman grup Master Data' })).toBeInTheDocument();
  });

  it('hides a page from a role, announces it, and can restore it', async () => {
    const user = userEvent.setup();
    renderTab();
    const cell = await screen.findByRole('checkbox', { name: 'Bendahara dapat membuka Kas & Rekening' });
    await user.click(cell);
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_page_access', {
        p_role: 'bendahara',
        p_path: '/admin/kas',
        p_allowed: false,
      }),
    );
    expect(await screen.findByText('Kas & Rekening disembunyikan dari Bendahara.')).toBeInTheDocument();
    await waitFor(() => expect(cell).not.toBeChecked());
    expect(screen.getByText('1 halaman disembunyikan')).toBeInTheDocument();

    await user.click(cell);
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_page_access', {
        p_role: 'bendahara',
        p_path: '/admin/kas',
        p_allowed: true,
      }),
    );
    expect(await screen.findByText('Kas & Rekening ditampilkan kembali untuk Bendahara.')).toBeInTheDocument();
    await waitFor(() => expect(cell).toBeChecked());
  });

  it('shows existing denies as unchecked', async () => {
    denies = [{ role: 'ketua_rt', path: '/admin/aset' }];
    renderTab();
    expect(
      await screen.findByRole('checkbox', { name: 'Ketua RT dapat membuka Aset & Peminjaman' }),
    ).not.toBeChecked();
    expect(
      screen.getByRole('checkbox', { name: 'Ketua Paguyuban dapat membuka Aset & Peminjaman' }),
    ).toBeChecked();
  });

  it('rolls the cell back and shows the server message when saving fails', async () => {
    const user = userEvent.setup();
    setError = { code: 'P0001', message: 'rbac.too_many_denies' };
    renderTab();
    const cell = await screen.findByRole('checkbox', { name: 'Bendahara dapat membuka Kas & Rekening' });
    await user.click(cell);
    expect(await screen.findByRole('alert')).toHaveTextContent(/batas 400/);
    await waitFor(() => expect(cell).toBeChecked());
  });

  it('resets one role after confirmation and disables the button when nothing is hidden', async () => {
    const user = userEvent.setup();
    denies = [
      { role: 'bendahara', path: '/admin/kas' },
      { role: 'ketua_rt', path: '/admin/aset' },
    ];
    renderTab();
    const reset = await screen.findByRole('button', { name: 'Kembalikan Bendahara ke bawaan' });
    expect(screen.getByRole('button', { name: 'Kembalikan Sekretaris ke bawaan' })).toBeDisabled();
    await user.click(reset);
    const dialog = await screen.findByRole('dialog', { name: 'Kembalikan Bendahara ke akses bawaan?' });
    expect(rpc).not.toHaveBeenCalledWith('reset_page_access', expect.anything());
    await user.click(within(dialog).getByRole('button', { name: 'Kembalikan' }));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('reset_page_access', { p_role: 'bendahara' }),
    );
    expect(await screen.findByText('1 pengaturan dikembalikan ke bawaan.')).toBeInTheDocument();
    expect(denies).toEqual([{ role: 'ketua_rt', path: '/admin/aset' }]);
  });

  it('resets every role from the global button after confirmation', async () => {
    const user = userEvent.setup();
    denies = [
      { role: 'bendahara', path: '/admin/kas' },
      { role: 'ketua_rt', path: '/admin/aset' },
    ];
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Kembalikan semua ke bawaan' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Kembalikan semua peran ke akses bawaan?',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Kembalikan' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('reset_page_access', {}));
    expect(await screen.findByText('2 pengaturan dikembalikan ke bawaan.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kembalikan semua ke bawaan' })).toBeDisabled();
  });

  it('is keyboard operable: space toggles the focused cell', async () => {
    const user = userEvent.setup();
    renderTab();
    const cell = await screen.findByRole('checkbox', { name: 'Ketua Paguyuban dapat membuka Data Warga' });
    cell.focus();
    await user.keyboard(' ');
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_page_access', {
        p_role: 'ketua_rw',
        p_path: '/admin/warga',
        p_allowed: false,
      }),
    );
  });
});
