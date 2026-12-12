import * as XLSX from 'xlsx';
import { logDataExport } from '@/lib/dataExportLog';

export interface ResidentExportInput {
  unit_label: string;
  rt_number: number;
  occupancy: string;
  household_status: string;
  full_name: string;
  relationship: string;
  gender: string | null;
  residency_status: string;
  phone: string | null;
  occupation: string | null;
  nik?: string | null;
  nik_masked?: string | null;
  kk_number?: string | null;
  kk_number_masked?: string | null;
}

export interface SafeResidentExportRow {
  Unit: string;
  RT: string;
  StatusHunian: string;
  StatusVerifikasi: string;
  NamaLengkap: string;
  Hubungan: string;
  JenisKelamin: string;
  StatusTinggal: string;
  Telepon: string;
  Pekerjaan: string;
}

export function buildResidentExportRows(rows: ResidentExportInput[]): SafeResidentExportRow[] {
  return rows.map((r) => ({
    Unit: r.unit_label,
    RT: `RT ${String(r.rt_number).padStart(2, '0')}`,
    StatusHunian: r.occupancy,
    StatusVerifikasi: r.household_status,
    NamaLengkap: r.full_name,
    Hubungan: r.relationship,
    JenisKelamin: r.gender ?? '-',
    StatusTinggal: r.residency_status,
    Telepon: r.phone ?? '-',
    Pekerjaan: r.occupation ?? '-',
  }));
}

export function downloadResidentsExcel(rows: ResidentExportInput[], filename = 'data-warga.xlsx') {
  const safeRows = buildResidentExportRows(rows);
  void logDataExport('residents_excel', safeRows.length);
  const worksheet = XLSX.utils.json_to_sheet(safeRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Daftar Warga');
  XLSX.writeFile(workbook, filename);
}
