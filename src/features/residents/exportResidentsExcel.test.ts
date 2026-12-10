import { describe, expect, it } from 'vitest';
import { buildResidentExportRows } from './exportResidentsExcel';

describe('buildResidentExportRows', () => {
  it('excludes all NIK and KK fields from resident directory Excel export', () => {
    const safeRows = buildResidentExportRows([
      {
        unit_label: 'C-12',
        rt_number: 3,
        occupancy: 'Pemilik',
        household_status: 'Terverifikasi',
        full_name: 'Bu Sari',
        relationship: 'Kepala keluarga',
        gender: 'Perempuan',
        residency_status: 'Tetap',
        phone: '628123456789',
        occupation: 'Wiraswasta',
        nik: '3201010101010001',
        nik_masked: '3201••••••••0001',
        kk_number: '3201010101019999',
        kk_number_masked: '3201••••••••9999',
      },
    ]);

    expect(safeRows).toHaveLength(1);
    const serialized = JSON.stringify(safeRows[0]);
    expect(serialized).not.toContain('3201010101010001');
    expect(serialized).not.toContain('3201••••••••0001');
    expect(serialized).not.toContain('3201010101019999');
    expect(serialized).not.toContain('nik');
    expect(serialized).not.toContain('kk_number');
  });
});
