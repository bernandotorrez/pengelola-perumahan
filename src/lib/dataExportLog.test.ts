import { beforeEach, describe, expect, it, vi } from 'vitest';
import { logDataExport, normalizeExportRowCount, sumSheetRows } from './dataExportLog';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }));

describe('dataExportLog', () => {
  beforeEach(() => {
    rpc.mockReset();
  });

  it('reports the export kind and row count through the RPC', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await logDataExport('residents_excel', 42);
    expect(rpc).toHaveBeenCalledWith('log_data_export', { p_kind: 'residents_excel', p_row_count: 42 });
  });

  it('never rejects, even when the RPC errors or throws', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'common.forbidden' } });
    await expect(logDataExport('finance_pdf', 1)).resolves.toBeUndefined();
    rpc.mockRejectedValueOnce(new Error('offline'));
    await expect(logDataExport('finance_pdf', 1)).resolves.toBeUndefined();
  });

  it('keeps row counts inside what the database accepts', () => {
    expect(normalizeExportRowCount(12.9)).toBe(12);
    expect(normalizeExportRowCount(-5)).toBe(0);
    expect(normalizeExportRowCount(Number.NaN)).toBe(0);
    expect(normalizeExportRowCount(Number.POSITIVE_INFINITY)).toBe(0);
    expect(normalizeExportRowCount(5_000_000)).toBe(1_000_000);
  });

  it('adds up the rows of every sheet', () => {
    expect(sumSheetRows([{ rows: [1, 2] }, { rows: [] }, { rows: [3] }])).toBe(3);
  });
});
