import '@/app/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as api from './api';
import { VotingDelegateCard } from './VotingDelegateCard';

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => undefined;
  Element.prototype.scrollIntoView ??= () => undefined;
});
afterEach(() => vi.restoreAllMocks());

function member(patch: Partial<api.ResidentRow>): api.ResidentRow {
  return {
    id: 'r-x',
    estate_id: 'e-1',
    household_id: 'hh-1',
    unit_id: 'u-1',
    rt_id: 'rt-1',
    user_id: 'u-x',
    full_name: 'Anggota',
    nickname: null,
    relationship: 'child',
    gender: null,
    birth_date: '1990-01-01',
    phone: null,
    religion: null,
    occupation: null,
    residency_status: 'permanent',
    nik_masked: null,
    is_active: true,
    joined_at: null,
    left_at: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...patch,
  } as api.ResidentRow;
}

function family(delegate: string | null = null): api.FamilyBundle {
  return {
    household: {
      id: 'hh-1',
      estate_id: 'e-1',
      unit_id: 'u-1',
      rt_id: 'rt-1',
      status: 'verified',
      occupancy: 'owner',
      head_resident_id: 'r-head',
      voting_delegate_resident_id: delegate,
      kk_number_masked: null,
      move_in_date: '2026-01-01',
      move_out_date: null,
      submitted_by: 'u-head',
      verified_by: null,
      verified_at: null,
      rejection_reason: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      unit_label: 'C-12',
      rt_number: 3,
    },
    residents: [
      member({ id: 'r-head', full_name: 'Bu Kepala', relationship: 'head' }),
      member({ id: 'r-adult', full_name: 'Dewasa Terhubung' }),
      member({ id: 'r-unlinked', full_name: 'Dewasa Tanpa Akun', user_id: null }),
      member({ id: 'r-child', full_name: 'Anak Kecil', birth_date: '2020-01-01' }),
      member({ id: 'r-nodate', full_name: 'Tanpa Tanggal Lahir', birth_date: null }),
      member({ id: 'r-gone', full_name: 'Sudah Pindah', is_active: false }),
    ],
  };
}

function renderCard(bundle: api.FamilyBundle) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <VotingDelegateCard family={bundle} />
    </QueryClientProvider>,
  );
}

describe('VotingDelegateCard', () => {
  it('offers only active adult members other than the head, and flags unlinked accounts', async () => {
    const user = userEvent.setup();
    renderCard(family());
    await user.click(screen.getByRole('combobox', { name: 'Pilih delegasi voting' }));
    const list = await screen.findByRole('listbox');
    const names = within(list).getAllByRole('option').map((option) => option.textContent);
    expect(names).toEqual([
      'Diwakili kepala keluarga',
      'Dewasa Terhubung',
      'Dewasa Tanpa Akun (akun belum terhubung)',
    ]);
  });

  it('saves the chosen delegate', async () => {
    const user = userEvent.setup();
    const save = vi.spyOn(api, 'updateVotingDelegate').mockResolvedValue(undefined);
    renderCard(family());
    await user.click(screen.getByRole('combobox', { name: 'Pilih delegasi voting' }));
    await user.click(await screen.findByRole('option', { name: 'Dewasa Terhubung' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith('hh-1', 'r-adult'));
  });

  it('shows an error when saving fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(api, 'updateVotingDelegate').mockRejectedValue(new Error('household.delegate_not_adult'));
    renderCard(family());
    await user.click(screen.getByRole('combobox', { name: 'Pilih delegasi voting' }));
    await user.click(await screen.findByRole('option', { name: 'Dewasa Terhubung' }));
    expect(await screen.findByText(/Delegasi gagal disimpan/)).toBeInTheDocument();
  });

  it('marks a stored delegate who is no longer eligible', async () => {
    renderCard(family('r-gone'));
    expect(screen.getByRole('combobox', { name: 'Pilih delegasi voting' })).toHaveTextContent(
      'Delegasi sebelumnya sudah tidak memenuhi syarat',
    );
  });
});
