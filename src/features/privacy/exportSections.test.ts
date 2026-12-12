import { describe, expect, it } from 'vitest';
import { buildExportModel, humanizeKey, translate as t } from './exportSections';

const exported = {
  format_version: 1,
  generated_at: '2026-12-12T03:30:00+00:00',
  account: { user_id: 'u-1', email: 'sari@kir2.test', created_at: '2026-01-02T00:00:00+00:00' },
  profile: { full_name: 'Bu Sari', phone: '6281200000001', avatar_path: 'a/b.jpg', text_scale: 1 },
  residents: [
    {
      id: 'r-1',
      full_name: 'Bu Sari',
      relationship: 'head',
      gender: 'female',
      birth_date: '1980-05-17',
      nik_masked: '3201••••••••0001',
      kk_number_masked: '3201••••••••9999',
      is_active: true,
      left_at: null,
    },
  ],
  payments: [
    { id: 'p-1', method: 'transfer', amount_rupiah: 150000, allocations: [{ bill_id: 'b-1', amount_rupiah: 150000 }] },
  ],
  panic_events: [],
  login_devices: [{ device: 'Chrome di Windows', first_seen_at: '2026-12-01T01:00:00+00:00' }],
  custom_extension: { some_field: 'x' },
};

describe('buildExportModel', () => {
  const model = buildExportModel(exported, t);
  const section = (key: string) => model.sections.find((s) => s.key === key);

  it('takes the header from the export and keeps meta keys out of the sections', () => {
    expect(model.name).toBe('Bu Sari');
    expect(model.email).toBe('sari@kir2.test');
    expect(model.generatedAt).toContain('2026');
    expect(model.sections.map((s) => s.key)).not.toContain('generated_at');
    expect(model.sections.map((s) => s.key)).not.toContain('format_version');
  });

  it('uses Indonesian titles and labels, with a readable fallback for unknown keys', () => {
    expect(section('residents')?.title).toBe('Data penghuni');
    expect(section('login_devices')?.title).toBe('Perangkat yang pernah dipakai masuk');
    expect(section('custom_extension')?.title).toBe('Custom extension');
    expect(section('custom_extension')?.records[0]?.[0]?.label).toBe('Some field');
    expect(humanizeKey('last_sign_in_at')).toBe('Last sign in at');
  });

  it('hides technical identifiers and formats values for people', () => {
    const resident = section('residents')?.records[0] ?? [];
    const labels = resident.map((f) => f.label);
    expect(labels).not.toContain('Id');
    const byLabel = Object.fromEntries(resident.map((f) => [f.label, f.value]));
    expect(byLabel['Hubungan keluarga']).toBe('Kepala keluarga');
    expect(byLabel['Aktif']).toBe('Ya');
    expect(byLabel['Keluar pada']).toBe('-');
    expect(byLabel['Tanggal lahir']).toMatch(/1980/);
    expect(section('profile')?.records[0]?.map((f) => f.label)).not.toContain('Avatar path');
  });

  it('keeps only masked identity numbers', () => {
    const resident = section('residents')?.records[0] ?? [];
    const byLabel = Object.fromEntries(resident.map((f) => [f.label, f.value]));
    expect(byLabel['NIK (tersamar)']).toBe('3201••••••••0001');
    expect(byLabel['No. KK (tersamar)']).toBe('3201••••••••9999');
  });

  it('never prints raw NIK or KK material, even if one slipped into the JSON', () => {
    const leaky = buildExportModel(
      {
        residents: [
          { full_name: 'Bu Sari', nik: '3201010101010001', nik_hash: 'abc', note: 'NIK 3201010101010001 di catatan' },
        ],
        profile: { kk_number: '3201010101019999', full_name: 'Bu Sari' },
      },
      t,
    );
    const printed = JSON.stringify(leaky);
    expect(printed).not.toContain('3201010101010001');
    expect(printed).not.toContain('3201010101019999');
    expect(printed).not.toContain('abc');
    expect(printed).toContain('••••');
  });

  it('flattens nested lists, formats rupiah and marks empty lists', () => {
    const payment = section('payments')?.records[0] ?? [];
    const byLabel = Object.fromEntries(payment.map((f) => [f.label, f.value]));
    expect(byLabel['Jumlah']).toMatch(/150\.000/);
    expect(byLabel['Alokasi']).toMatch(/Jumlah: .*150\.000/);
    expect(byLabel['Alokasi']).not.toContain('b-1');
    expect(byLabel['Metode']).toBe('Transfer bank');
    expect(section('panic_events')?.records).toEqual([]);
    expect(section('panic_events')?.isList).toBe(true);
    expect(section('profile')?.isList).toBe(false);
  });

  it('survives input that is not an object', () => {
    expect(buildExportModel(null, t).sections).toEqual([]);
    expect(buildExportModel('x', t).name).toBeNull();
  });
});
