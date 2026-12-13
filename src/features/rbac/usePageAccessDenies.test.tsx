import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => rpc(...args) },
}));

import { usePageAccessDenies } from './usePageAccessDenies';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

beforeEach(() => rpc.mockClear());

describe('usePageAccessDenies', () => {
  it('returns the estate denies once loaded', async () => {
    rpc.mockResolvedValue({ data: [{ role: 'bendahara', path: '/admin/kas' }], error: null });
    const { result } = renderHook(() => usePageAccessDenies('e-1', true), { wrapper });
    expect(result.current).toEqual([]);
    await waitFor(() => expect(result.current).toEqual([{ role: 'bendahara', path: '/admin/kas' }]));
  });

  it('stays on the defaults (no denies) when the request fails', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'common.forbidden' } });
    const { result } = renderHook(() => usePageAccessDenies('e-1', true), { wrapper });
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(result.current).toEqual([]);
  });

  it('does not call the backend when disabled (non-admin areas, aal1)', () => {
    renderHook(() => usePageAccessDenies('e-1', false), { wrapper });
    renderHook(() => usePageAccessDenies('', true), { wrapper });
    expect(rpc).not.toHaveBeenCalled();
  });
});
