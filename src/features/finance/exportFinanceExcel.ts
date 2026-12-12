import * as XLSX from 'xlsx';
import { logDataExport } from '@/lib/dataExportLog';
import type { FinanceReportData } from './api';
import { countFinanceReportRows } from './exportRowCount';

export function buildFinanceReportsWorkbook(data: FinanceReportData): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  const wsCashFlow = XLSX.utils.json_to_sheet(
    data.cash_flow.map((acc) => ({
      Akun_Kas: acc.name,
      Tipe: acc.type,
      Saldo_Awal_Rp: acc.opening_balance,
      Pemasukan_Rp: acc.total_in,
      Pengeluaran_Rp: acc.total_out,
      Saldo_Akhir_Rp: acc.closing_balance,
    })),
  );
  XLSX.utils.book_append_sheet(wb, wsCashFlow, 'Arus Kas');

  const wsLedger = XLSX.utils.json_to_sheet(
    data.daily_ledger.map((tx) => ({
      Tanggal: tx.trx_date,
      Kas: tx.account_name,
      Kategori: tx.category_name,
      Arah: tx.direction,
      Nominal_Rp: tx.amount,
      Keterangan: tx.description,
      Reklasifikasi: tx.is_reclassification ? 'Ya' : 'Tidak',
    })),
  );
  XLSX.utils.book_append_sheet(wb, wsLedger, 'Buku Kas Harian');

  const wsIpl = XLSX.utils.json_to_sheet(
    data.ipl_recap.map((r) => ({
      RT: r.rt_number,
      Blok: r.block_code,
      Total_Rumah: r.billable_units,
      Lunas: r.paid_units,
      Menunggu: r.pending_units,
      Belum_Bayar: r.unpaid_units,
      Kepatuhan_Persen: r.compliance_percent,
      Ditagih_Rp: r.billed_amount,
      Terkumpul_Rp: r.collected_amount,
    })),
  );
  XLSX.utils.book_append_sheet(wb, wsIpl, 'Rekap IPL');

  const wsArrears = XLSX.utils.json_to_sheet(
    data.arrears.map((a) => ({
      Rumah: a.unit_label,
      RT: a.rt_number,
      Bulan_Tunggakan: a.months_unpaid,
      Total_Tunggakan_Rp: a.total_arrears,
    })),
  );
  XLSX.utils.book_append_sheet(wb, wsArrears, 'Daftar Tunggakan');

  const wsLevies = XLSX.utils.json_to_sheet(
    data.levies_recap.map((l) => ({
      Nama_Iuran: l.name,
      Jatuh_Tempo: l.due_date,
      Tarif_Rp: l.amount_per_unit,
      Total_Tagihan: l.total_bills,
      Lunas: l.paid_bills,
      Terkumpul_Rp: l.collected_amount,
    })),
  );
  XLSX.utils.book_append_sheet(wb, wsLevies, 'Iuran Insidental');

  return wb;
}

export function downloadFinanceReportsExcel(data: FinanceReportData): void {
  const wb = buildFinanceReportsWorkbook(data);
  void logDataExport('finance_excel', countFinanceReportRows(data));
  XLSX.writeFile(wb, `laporan-keuangan-${data.meta.period.slice(0, 7)}.xlsx`);
}
