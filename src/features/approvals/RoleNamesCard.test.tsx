import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from './api';
import { RoleNamesCard } from './RoleNamesCard';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('./api', () => ({
  getRoleLabels: vi.fn(async () => ({ ketua_rw: 'Ketua Paguyuban', bendahara: 'Bendahara' })),
  setRoleLabels: vi.fn(async () => undefined),
}));

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RoleNamesCard />
    </QueryClientProvider>,
  );
}

describe('RoleNamesCard', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renames roles for the estate, sending an empty value for the ones left at their default', async () => {
    const user = userEvent.setup();
    renderCard();
    const field = await screen.findByLabelText('Nama untuk Ketua Paguyuban');
    await user.clear(field);
    await user.type(field, 'Ketua Umum');
    await user.click(screen.getByRole('button', { name: 'Simpan nama jabatan' }));
    await waitFor(() => expect(api.setRoleLabels).toHaveBeenCalledTimes(1));
    expect(api.setRoleLabels).toHaveBeenCalledWith({
      ketua_rw: 'Ketua Umum',
      ketua_rt: '',
      bendahara: '',
      sekretaris: '',
      koordinator_security: '',
      security: '',
    });
  });

  it('shows a clear message when two roles would read the same', async () => {
    vi.mocked(api.setRoleLabels).mockRejectedValueOnce({ code: 'P0001', message: 'approval.label_taken' });
    const user = userEvent.setup();
    renderCard();
    await screen.findByLabelText('Nama untuk Ketua Paguyuban');
    await user.click(screen.getByRole('button', { name: 'Simpan nama jabatan' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('sudah dipakai')));
  });
});
