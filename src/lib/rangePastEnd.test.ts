import { describe, expect, it, vi } from 'vitest';
import { listAdminBillsPage } from '@/features/billing/api';
import { listCashTransactionsPage } from '@/features/finance/api';
import { listAssetsPage } from '@/features/assets/api';
import { listUnitsPage } from '@/features/structure/api';
import { listVendorsPage } from '@/features/vendors/api';
import { isRangeNotSatisfiable } from './pagination';

// A chainable query builder that resolves like PostgREST does for a page past the end: HTTP 416, PGRST103.
const pastEnd = vi.hoisted(() => {
  const result = { data: null, count: null, error: { code: 'PGRST103', message: 'Requested range not satisfiable' } };
  const builder: unknown = new Proxy(
    {},
    {
      get: (_target, prop) =>
        prop === 'then' ? (resolve: (v: unknown) => void) => resolve(result) : () => builder,
    },
  );
  return builder;
});
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => pastEnd, rpc: () => pastEnd } }));

describe('isRangeNotSatisfiable', () => {
  it('recognises the PostgREST "range past the end" error only', () => {
    expect(isRangeNotSatisfiable({ code: 'PGRST103' })).toBe(true);
    expect(isRangeNotSatisfiable({ code: '42501' })).toBe(false);
    expect(isRangeNotSatisfiable(null)).toBe(false);
  });
});

describe('a page past the end of the list', () => {
  it('is an empty page, not an error, for every paged list', async () => {
    const empty = { rows: [], total: 0 };
    await expect(listUnitsPage({ page: 9, pageSize: 10 })).resolves.toEqual(empty);
    await expect(listAdminBillsPage({}, 9, 10)).resolves.toEqual(empty);
    await expect(listCashTransactionsPage({}, 9, 10)).resolves.toEqual(empty);
    await expect(listAssetsPage('est-1', 9, 10)).resolves.toEqual(empty);
    await expect(listVendorsPage('est-1', {}, 9, 10)).resolves.toEqual(empty);
  });
});
