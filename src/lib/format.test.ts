import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatPeriod, formatRupiah } from './format';

describe('format', () => {
  it('formats rupiah currency without decimals', () => {
    expect(formatRupiah(150000)).toBe('Rp\u00A0150.000');
    expect(formatRupiah(0)).toBe('Rp\u00A00');
  });

  it('formats dates in Asia/Jakarta timezone including UTC midnight rollover', () => {
    expect(formatDate('2026-12-10T03:00:00Z')).toBe('10 Des 2026');
    expect(formatDate('2026-11-30T18:00:00Z')).toBe('1 Des 2026');
  });

  it('formats date time in 24h dot notation', () => {
    expect(formatDateTime('2026-12-10T07:05:00Z')).toBe('10 Des 2026, 14.05');
  });

  it('formats billing period month and year', () => {
    expect(formatPeriod('2026-12-01')).toBe('Desember 2026');
  });
});
