import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => rpc(...args) },
}));

import {
  createEstateRole,
  listEstateRoles,
  loadPageDenies,
  pageAccessKey,
  resetPageAccess,
  setPageAccess,
} from './api';

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

beforeEach(() => {
  rpc.mockClear();
});

describe('estate role RPC wrappers', () => {
  it('maps list_estate_roles rows and tolerates a null description and odd holder JSON', async () => {
    rpc.mockResolvedValue({
      data: [
        {
          id: 'r-1',
          name: 'Wakil Bendahara',
          description: null,
          base_roles: ['bendahara', 'super_admin'],
          holder_count: 1,
          holders: [
            { user_id: 'u-1', full_name: 'Sari', rt_id: null, rt_number: null },
            { full_name: 'tanpa id' },
            'bukan objek',
          ],
          created_at: '2026-12-18T00:00:00Z',
          updated_at: '2026-12-18T00:00:00Z',
        },
      ],
      error: null,
    });
    const [role] = await listEstateRoles();
    expect(role).toMatchObject({
      id: 'r-1',
      description: '',
      baseRoles: ['bendahara'],
      holderCount: 1,
      holders: [{ userId: 'u-1', fullName: 'Sari', rtId: null, rtNumber: null }],
    });
  });

  it('trims input and sends an empty description instead of null', async () => {
    rpc.mockResolvedValue({ data: 'new-id', error: null });
    await createEstateRole({ name: '  Wakil  ', description: '', baseRoles: ['bendahara'] });
    expect(rpc).toHaveBeenCalledWith('create_estate_role', {
      p_name: 'Wakil',
      p_description: '',
      p_base_roles: ['bendahara'],
    });
  });

  it('throws an AppError whose key is translatable', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '23505', message: 'rbac.name_taken' } });
    await expect(
      createEstateRole({ name: 'Wakil', description: '', baseRoles: ['bendahara'] }),
    ).rejects.toMatchObject({ messageKey: 'rbac.name_taken' });
  });

  it('calls set_page_access and reset_page_access with the documented arguments', async () => {
    rpc.mockResolvedValue({ data: 3, error: null });
    await setPageAccess({ role: 'bendahara', path: '/admin/kas', allowed: false });
    expect(rpc).toHaveBeenLastCalledWith('set_page_access', {
      p_role: 'bendahara',
      p_path: '/admin/kas',
      p_allowed: false,
    });
    expect(await resetPageAccess()).toBe(3);
    expect(rpc).toHaveBeenLastCalledWith('reset_page_access', {});
    await resetPageAccess('ketua_rt');
    expect(rpc).toHaveBeenLastCalledWith('reset_page_access', { p_role: 'ketua_rt' });
  });
});

describe('loadPageDenies', () => {
  it('returns the estate denies and caches them under the estate key', async () => {
    rpc.mockResolvedValue({ data: [{ role: 'bendahara', path: '/admin/kas' }], error: null });
    const qc = client();
    expect(await loadPageDenies(qc, 'e-1')).toEqual([{ role: 'bendahara', path: '/admin/kas' }]);
    expect(qc.getQueryData(pageAccessKey('e-1'))).toHaveLength(1);
    // A second call inside the stale window reuses the cache.
    await loadPageDenies(qc, 'e-1');
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('fails open to no denies when the request fails', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'common.forbidden' } });
    expect(await loadPageDenies(client(), 'e-1')).toEqual([]);
  });

  it('fails open to the last known denies when a refresh fails', async () => {
    const qc = client();
    qc.setQueryData(pageAccessKey('e-1'), [{ role: 'ketua_rt', path: '/admin/aset' }], {
      updatedAt: Date.now() - 10 * 60_000,
    });
    rpc.mockImplementation(async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(await loadPageDenies(qc, 'e-1')).toEqual([{ role: 'ketua_rt', path: '/admin/aset' }]);
  });
});
