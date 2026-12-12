import '@/app/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as api from './api';
import { VotingRightsSettings } from './VotingRightsSettings';

afterEach(() => vi.restoreAllMocks());

function renderSettings() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <VotingRightsSettings estateId="e-1" />
    </QueryClientProvider>,
  );
}

describe('VotingRightsSettings', () => {
  it('shows the current mode and only enables saving after a change', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'readVotingRight').mockResolvedValue('occupant');
    const save = vi.spyOn(api, 'saveVotingRight').mockResolvedValue('owner');
    renderSettings();

    const occupant = await screen.findByRole('radio', { name: 'Penghuni rumah' });
    expect(occupant).toBeChecked();
    const submit = screen.getByRole('button', { name: 'Simpan hak suara' });
    expect(submit).toBeDisabled();

    await user.click(screen.getByRole('radio', { name: 'Pemilik rumah' }));
    expect(submit).toBeEnabled();
    await user.click(submit);
    await waitFor(() => expect(save).toHaveBeenCalledWith('e-1', 'owner'));
  });

  it('offers a retry when the setting cannot be loaded', async () => {
    const user = userEvent.setup();
    const read = vi
      .spyOn(api, 'readVotingRight')
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue('owner');
    renderSettings();
    await screen.findByText('Pengaturan hak suara gagal dimuat.');
    await user.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(await screen.findByRole('radio', { name: 'Pemilik rumah' })).toBeChecked();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('reports a failed save', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'readVotingRight').mockResolvedValue('occupant');
    vi.spyOn(api, 'saveVotingRight').mockRejectedValue(new Error('rls'));
    renderSettings();
    await user.click(await screen.findByRole('radio', { name: 'Pemilik rumah' }));
    await user.click(screen.getByRole('button', { name: 'Simpan hak suara' }));
    expect(await screen.findByText('Pengaturan hak suara gagal disimpan.')).toBeInTheDocument();
  });
});
