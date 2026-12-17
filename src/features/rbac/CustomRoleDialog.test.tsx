import '@/app/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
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

import { CustomRoleDialog, validateCustomRole } from './CustomRoleDialog';
import type { EstateRole } from './api';

beforeEach(() => {
  rpc.mockClear();
});

function renderDialog(props: { role?: EstateRole } = {}) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CustomRoleDialog role={props.role} onClose={onClose} onSaved={onSaved} />
    </QueryClientProvider>,
  );
  return { onClose, onSaved };
}

describe('validateCustomRole', () => {
  it('requires a 2-60 character name, at most 300 description characters, and one role', () => {
    expect(validateCustomRole({ name: ' a ', description: '', baseRoles: [] })).toEqual({
      name: true,
      description: false,
      roles: true,
    });
    expect(
      validateCustomRole({ name: 'x'.repeat(61), description: 'y'.repeat(301), baseRoles: ['security'] }),
    ).toEqual({ name: true, description: true, roles: false });
    expect(
      validateCustomRole({ name: 'Wakil Bendahara', description: '', baseRoles: ['bendahara'] }),
    ).toEqual({ name: false, description: false, roles: false });
  });
});

describe('CustomRoleDialog', () => {
  it('offers the six assignable roles with descriptions, never Admin Sistem, and warns about full powers', () => {
    renderDialog();
    for (const name of [
      'Ketua Paguyuban',
      'Ketua RT',
      'Bendahara',
      'Sekretaris',
      'Koordinator Security',
      'Security',
    ]) {
      expect(screen.getByRole('checkbox', { name })).toBeInTheDocument();
    }
    expect(screen.queryByRole('checkbox', { name: 'Admin Sistem' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(6);
    expect(
      screen.getByRole('checkbox', { name: 'Bendahara' }),
    ).toHaveAccessibleDescription(/Mengelola keuangan perumahan/);
    expect(screen.getByText(/SEMUA hak setiap peran/)).toBeInTheDocument();
  });

  it('blocks submit and shows every error when the form is empty', async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(screen.getByRole('button', { name: 'Buat peran' }));
    expect(screen.getByText('Nama peran harus 2 sampai 60 karakter.')).toBeInTheDocument();
    expect(screen.getByText('Pilih minimal satu peran sistem.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Nama peran/ })).toHaveFocus();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('validates live: a short name on blur, the character counter, and clearing the role error', async () => {
    const user = userEvent.setup();
    renderDialog();
    const name = screen.getByRole('textbox', { name: /Nama peran/ });
    await user.type(name, 'A');
    await user.tab();
    expect(screen.getByText('Nama peran harus 2 sampai 60 karakter.')).toBeInTheDocument();
    await user.type(name, 'b');
    expect(screen.queryByText('Nama peran harus 2 sampai 60 karakter.')).not.toBeInTheDocument();

    const box = screen.getByRole('checkbox', { name: 'Sekretaris' });
    await user.click(box);
    await user.click(box);
    expect(screen.getByText('Pilih minimal satu peran sistem.')).toBeInTheDocument();
    await user.click(box);
    expect(screen.queryByText('Pilih minimal satu peran sistem.')).not.toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: /Deskripsi/ }), 'abc');
    expect(screen.getByText('3 dari 300 karakter')).toBeInTheDocument();
  });

  it('creates a role with the ticked bundle and reports it', async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: 'new-role', error: null });
    const { onSaved, onClose } = renderDialog();
    await user.type(screen.getByRole('textbox', { name: /Nama peran/ }), '  Bendahara & Sekretaris ');
    await user.click(screen.getByRole('checkbox', { name: 'Sekretaris' }));
    await user.click(screen.getByRole('checkbox', { name: 'Bendahara' }));
    await user.click(screen.getByRole('button', { name: 'Buat peran' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(rpc).toHaveBeenCalledWith('create_estate_role', {
      p_name: 'Bendahara & Sekretaris',
      p_description: '',
      p_base_roles: ['bendahara', 'sekretaris'],
    });
    expect(onSaved).toHaveBeenCalledWith('Peran kustom "Bendahara & Sekretaris" dibuat.');
  });

  it('shows a taken name on the name field and keeps the dialog open', async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: null, error: { code: '23505', message: 'rbac.name_taken' } });
    const { onClose } = renderDialog();
    await user.type(screen.getByRole('textbox', { name: /Nama peran/ }), 'Wakil');
    await user.click(screen.getByRole('checkbox', { name: 'Bendahara' }));
    await user.click(screen.getByRole('button', { name: 'Buat peran' }));
    expect(
      await screen.findByText('Nama peran ini sudah dipakai di perumahan Anda. Pilih nama lain.'),
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('edits an existing role and warns that holders are affected', async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: null, error: null });
    const role: EstateRole = {
      id: 'r-1',
      name: 'Wakil Bendahara',
      description: 'Membantu bendahara',
      baseRoles: ['bendahara'],
      holderCount: 2,
      holders: [],
      createdAt: '',
      updatedAt: '',
    };
    const { onSaved } = renderDialog({ role });
    expect(screen.getByRole('textbox', { name: /Nama peran/ })).toHaveValue('Wakil Bendahara');
    expect(screen.getByRole('checkbox', { name: 'Bendahara' })).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: 'Sekretaris' }));
    expect(screen.getByText(/langsung berlaku untuk 2 pemegang/)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Ketua RT' }));
    expect(screen.getByText(/Pemegang yang belum punya RT/)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Ketua RT' }));
    await user.click(screen.getByRole('button', { name: 'Simpan perubahan' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(rpc).toHaveBeenCalledWith('update_estate_role', {
      p_id: 'r-1',
      p_name: 'Wakil Bendahara',
      p_description: 'Membantu bendahara',
      p_base_roles: ['bendahara', 'sekretaris'],
    });
  });

  it('shows a non-name server error as an alert', async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({
      data: null,
      error: { code: 'P0001', message: 'rbac.rt_required_for_holders' },
    });
    renderDialog();
    await user.type(screen.getByRole('textbox', { name: /Nama peran/ }), 'Wakil');
    await user.click(screen.getByRole('checkbox', { name: 'Ketua RT' }));
    await user.click(screen.getByRole('button', { name: 'Buat peran' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/belum punya RT/);
  });
});
