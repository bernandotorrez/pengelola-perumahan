import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EXPORT_CHUNK,
  EXPORT_MAX_CHUNKS,
  getResidentDirectorySummary,
  listAllResidentDirectory,
  listResidentDirectoryPage,
} from './directoryApi';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }));

const row = (n: number, total: number) => ({
  resident_id: `r-${n}`,
  household_id: `h-${n}`,
  rt_id: 'rt-1',
  rt_number: 1,
  unit_label: `C-${n}`,
  occupancy: 'owner',
  household_status: 'verified',
  full_name: `Warga ${n}`,
  relationship: 'head',
  gender: null,
  residency_status: 'permanent',
  phone: null,
  occupation: null,
  total_count: total,
});
const offsetOf = (call: unknown[]) => (call[1] as { p_offset: number }).p_offset;
const rows = (from: number, count: number, total: number) =>
  Array.from({ length: count }, (_, i) => row(from + i, total));

describe('listResidentDirectoryPage', () => {
  // A block body: returning the mock from beforeEach would make vitest call it as a teardown.
  beforeEach(() => {
    rpc.mockReset();
  });

  it('asks the server for the right slice with the filters', async () => {
    rpc.mockResolvedValue({ data: rows(1, 2, 37), error: null });
    await listResidentDirectoryPage({ rtId: 'rt-1', status: 'verified', search: 'sari' }, 3, 25);
    expect(rpc).toHaveBeenCalledWith('list_resident_directory', {
      p_rt_id: 'rt-1',
      p_status: 'verified',
      p_search: 'sari',
      p_limit: 25,
      p_offset: 50,
    });
  });

  it('returns the rows without the count column and the total from the first row', async () => {
    rpc.mockResolvedValue({ data: rows(1, 2, 37), error: null });
    const page = await listResidentDirectoryPage({}, 1, 10);
    expect(page.total).toBe(37);
    expect(page.rows).toHaveLength(2);
    expect(page.rows[0]).not.toHaveProperty('total_count');
    expect(page.rows[0]?.full_name).toBe('Warga 1');
  });

  it('reports zero rows as zero total', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    expect(await listResidentDirectoryPage({}, 1, 10)).toEqual({ rows: [], total: 0 });
  });

  it('throws what the server returns', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'boom', code: 'XX000' } });
    await expect(listResidentDirectoryPage({}, 1, 10)).rejects.toMatchObject({ message: 'boom' });
  });
});

describe('getResidentDirectorySummary', () => {
  it('reads the four numbers', async () => {
    rpc.mockResolvedValue({ data: { residents: 9, households: 4, verified: 3, pending: 1 }, error: null });
    expect(await getResidentDirectorySummary()).toEqual({ residents: 9, households: 4, verified: 3, pending: 1 });
  });
});

describe('listAllResidentDirectory', () => {
  // A block body: returning the mock from beforeEach would make vitest call it as a teardown.
  beforeEach(() => {
    rpc.mockReset();
  });

  it('reads chunks of 500 until the server runs out', async () => {
    rpc
      .mockResolvedValueOnce({ data: rows(1, EXPORT_CHUNK, 1120), error: null })
      .mockResolvedValueOnce({ data: rows(501, EXPORT_CHUNK, 1120), error: null })
      .mockResolvedValueOnce({ data: rows(1001, 120, 1120), error: null });
    const all = await listAllResidentDirectory({ rtId: 'rt-1' });
    expect(all.rows).toHaveLength(1120);
    expect(all.truncated).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(3);
    expect(rpc).toHaveBeenNthCalledWith(2, 'list_resident_directory', expect.objectContaining({ p_rt_id: 'rt-1', p_limit: 500, p_offset: 500 }));
  });

  it('stops after the maximum number of chunks and says it was cut short', async () => {
    rpc.mockImplementation(async (...call: unknown[]) => ({
      data: rows(offsetOf(call) + 1, EXPORT_CHUNK, 50_000),
      error: null,
    }));
    const all = await listAllResidentDirectory({});
    expect(rpc).toHaveBeenCalledTimes(EXPORT_MAX_CHUNKS);
    expect(all.rows).toHaveLength(EXPORT_CHUNK * EXPORT_MAX_CHUNKS);
    expect(all.truncated).toBe(true);
  });

  it('is not truncated when the last allowed chunk is exactly the end', async () => {
    rpc.mockImplementation(async (...call: unknown[]) => ({
      data: rows(offsetOf(call) + 1, EXPORT_CHUNK, EXPORT_CHUNK * EXPORT_MAX_CHUNKS),
      error: null,
    }));
    const all = await listAllResidentDirectory({});
    expect(all.truncated).toBe(false);
  });
});
