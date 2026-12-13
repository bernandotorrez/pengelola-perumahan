import '@/app/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as adminApi from '@/features/settings/administration/api';

const rpc = vi.fn();
const refresh = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => rpc(...args) },
}));
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    claims: { estate_id: 'e-1', roles: ['super_admin'], aal: 'aal2', claims_version: 1 },
    session: { user: { id: 'u-admin' } },
    refresh,
  }),
}));

import { CustomRolesTab } from './CustomRolesTab';

type Holder = { user_id: string; full_name: string; rt_id: string | null; rt_number: number | null };
type Row = {
  id: string;
  name: string;
  description: string | null;
  base_roles: string[];
  holders: Holder[];
};

let rows: Row[] = [];

function installBackend() {
  rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
    if (name === 'list_estate_roles') {
      return {
        data: rows.map((row) => ({
          ...row,
          holder_count: row.holders.length,
          created_at: '2026-12-18T00:00:00Z',
          updated_at: '2026-12-18T00:00:00Z',
        })),
        error: null,
      };
    }
    const row = rows.find((candidate) => candidate.id === args.p_estate_role_id || candidate.id === args.p_id);
    if (name === 'assign_estate_role' && row) {
      row.holders.push({
        user_id: String(args.p_user_id),
        full_name: args.p_user_id === 'u-budi' ? 'Budi' : 'Sari',
        rt_id: typeof args.p_rt_id === 'string' ? args.p_rt_id : null,
        rt_number: typeof args.p_rt_id === 'string' ? 3 : null,
      });
    }
    if (name === 'revoke_estate_role' && row) {
      row.holders = row.holders.filter((holder) => holder.user_id !== args.p_user_id);
    }
    if (name === 'delete_estate_role') rows = rows.filter((candidate) => candidate.id !== args.p_id);
    return { data: null, error: null };
  });
}

function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <CustomRolesTab />
    </QueryClientProvider>,
  );
}

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => undefined;
  Element.prototype.scrollIntoView ??= () => undefined;
});
beforeEach(() => {
  rpc.mockClear();
  refresh.mockClear();
  rows = [
    {
      id: 'r-bend',
      name: 'Wakil Bendahara',
      description: 'Membantu bendahara',
      base_roles: ['bendahara'],
      holders: [{ user_id: 'u-sari', full_name: 'Sari', rt_id: null, rt_number: null }],
    },
    {
      id: 'r-rt',
      name: 'Koordinator RT',
      description: null,
      base_roles: ['ketua_rt', 'sekretaris'],
      holders: [],
    },
  ];
  installBackend();
  vi.spyOn(adminApi, 'listEstateProfiles').mockResolvedValue([
    { id: 'u-budi', full_name: 'Budi' },
    { id: 'u-sari', full_name: 'Sari' },
  ]);
  vi.spyOn(adminApi, 'listRoleScopes').mockResolvedValue([
    { id: 'rt-3', number: 3, name: null },
  ]);
});
afterEach(() => vi.restoreAllMocks());

describe('CustomRolesTab', () => {
  it('lists the roles with bundle chips and holder counts, and explains the model', async () => {
    renderTab();
    const table = await screen.findByRole('table');
    const bend = within(table).getByRole('row', { name: /Wakil Bendahara/ });
    expect(within(bend).getByText('Membantu bendahara')).toBeInTheDocument();
    expect(within(bend).getByText('Bendahara')).toBeInTheDocument();
    expect(within(bend).getByText('1 orang')).toBeInTheDocument();
    const rt = within(table).getByRole('row', { name: /Koordinator RT/ });
    expect(within(rt).getByText('Ketua RT')).toBeInTheDocument();
    expect(within(rt).getByText('Sekretaris')).toBeInTheDocument();
    expect(screen.getByText(/Peran kustom tidak membuat hak baru/)).toBeInTheDocument();
  });

  it('shows an empty state with a create action', async () => {
    rows = [];
    renderTab();
    expect(await screen.findByText('Belum ada peran kustom')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Buat peran kustom' })).toBeInTheDocument();
  });

  it('assigns a holder, announces it, and refreshes the list', async () => {
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Kelola pemegang Wakil Bendahara' }));
    const dialog = await screen.findByRole('dialog', { name: 'Pemegang Wakil Bendahara' });
    const holders = within(dialog).getByRole('region', { name: 'Daftar pemegang Wakil Bendahara' });
    expect(within(holders).getByText('Sari')).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox', { name: 'Cakupan RT' })).not.toBeInTheDocument();

    const assign = within(dialog).getByRole('button', { name: 'Tetapkan' });
    expect(assign).toBeDisabled();
    await user.click(await within(dialog).findByRole('combobox', { name: 'Akun' }));
    await user.click(await screen.findByRole('option', { name: 'Budi' }));
    expect(assign).toBeEnabled();
    await user.click(assign);

    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('assign_estate_role', {
        p_user_id: 'u-budi',
        p_estate_role_id: 'r-bend',
        p_rt_id: undefined,
      }),
    );
    expect(
      await within(dialog).findByText('Budi sekarang memegang Wakil Bendahara.'),
    ).toBeInTheDocument();
    expect(await within(dialog).findAllByRole('button', { name: /^Cabut/ })).toHaveLength(2);
    // The signed-in admin was not the target, so claims are not refreshed.
    expect(refresh).not.toHaveBeenCalled();
  });

  it('requires an RT when the bundle contains Ketua RT and sends it', async () => {
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Kelola pemegang Koordinator RT' }));
    const dialog = await screen.findByRole('dialog', { name: 'Pemegang Koordinator RT' });
    await user.click(await within(dialog).findByRole('combobox', { name: 'Akun' }));
    await user.click(await screen.findByRole('option', { name: 'Budi' }));
    const assign = within(dialog).getByRole('button', { name: 'Tetapkan' });
    expect(assign).toBeDisabled();
    await user.click(within(dialog).getByRole('combobox', { name: 'Cakupan RT' }));
    await user.click(await screen.findByRole('option', { name: 'RT 3' }));
    expect(assign).toBeEnabled();
    await user.click(assign);
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('assign_estate_role', {
        p_user_id: 'u-budi',
        p_estate_role_id: 'r-rt',
        p_rt_id: 'rt-3',
      }),
    );
    const holders = within(dialog).getByRole('region', { name: 'Daftar pemegang Koordinator RT' });
    expect(await within(holders).findByText(/Budi/)).toHaveTextContent('Budi · RT 3');
  });

  it('revokes a holder only after confirmation', async () => {
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Kelola pemegang Wakil Bendahara' }));
    const dialog = await screen.findByRole('dialog', { name: 'Pemegang Wakil Bendahara' });
    await user.click(
      within(dialog).getByRole('button', { name: 'Cabut Sari dari Wakil Bendahara' }),
    );
    expect(rpc).not.toHaveBeenCalledWith('revoke_estate_role', expect.anything());
    const confirm = await screen.findByRole('dialog', { name: /Cabut Sari dari Wakil Bendahara\?/ });
    await user.click(within(confirm).getByRole('button', { name: 'Cabut pemegang' }));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('revoke_estate_role', {
        p_user_id: 'u-sari',
        p_estate_role_id: 'r-bend',
      }),
    );
    expect(await screen.findByText('Sari dicabut dari Wakil Bendahara.')).toBeInTheDocument();
    expect(await within(dialog).findByText('Belum ada pemegang.')).toBeInTheDocument();
  });

  it('shows a server error from assigning', async () => {
    const user = userEvent.setup();
    renderTab();
    rpc.mockImplementation(async (name: string) =>
      name === 'assign_estate_role'
        ? { data: null, error: { code: 'P0001', message: 'rbac.user_not_found' } }
        : { data: rows.map((row) => ({ ...row, holder_count: 0, created_at: '', updated_at: '' })), error: null },
    );
    await user.click(await screen.findByRole('button', { name: 'Kelola pemegang Wakil Bendahara' }));
    const dialog = await screen.findByRole('dialog', { name: 'Pemegang Wakil Bendahara' });
    await user.click(await within(dialog).findByRole('combobox', { name: 'Akun' }));
    await user.click(await screen.findByRole('option', { name: 'Budi' }));
    await user.click(within(dialog).getByRole('button', { name: 'Tetapkan' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Akun tidak ditemukan di perumahan ini atau sudah dianonimkan.',
    );
  });

  it('deletes a role after a confirmation that names the consequence for holders', async () => {
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Hapus Wakil Bendahara' }));
    const confirm = await screen.findByRole('dialog', { name: 'Hapus peran kustom "Wakil Bendahara"?' });
    expect(within(confirm).getByText(/1 pemegang akan kehilangan peran/)).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('delete_estate_role', expect.anything());
    await user.click(within(confirm).getByRole('button', { name: 'Hapus peran' }));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('delete_estate_role', { p_id: 'r-bend' }),
    );
    expect(await screen.findByText('Peran kustom "Wakil Bendahara" dihapus.')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('row', { name: /Wakil Bendahara/ })).not.toBeInTheDocument(),
    );
  });
});
