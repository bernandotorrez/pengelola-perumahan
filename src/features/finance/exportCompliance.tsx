import { logDataExport, sumSheetRows } from '@/lib/dataExportLog';
import {
  getArrearsList,
  type ArrearItem,
  type ArrearsFilters,
  type ComplianceDashboardData,
} from './api';

export type ReportSheet = { title: string; header: string[]; rows: (string | number)[][] };

export async function exportCompliance(
  kind: 'excel' | 'pdf',
  report: ComplianceDashboardData,
  filters: ArrearsFilters,
) {
  const arrears: ArrearItem[] = [];
  let cursor: string | undefined;
  do {
    const batch = await getArrearsList(filters, cursor, 100);
    arrears.push(...batch);
    cursor = batch.length === 100 ? batch.at(-1)?.unit_label : undefined;
  } while (cursor);

  const counts = ['Rumah', 'Lunas', 'Belum bayar', 'Menunggu verifikasi', 'Kepatuhan (%)'];
  const sheets: ReportSheet[] = [
    {
      title: 'Tren 12 bulan',
      header: ['Bulan', 'Rumah', 'Lunas', 'Kepatuhan (%)', 'Terkumpul (Rp)'],
      rows: report.trend_12m.map((row) => [
        row.period.slice(0, 7),
        row.billable_units,
        row.paid_units,
        row.compliance_percent,
        row.collected_amount,
      ]),
    },
    {
      title: 'Rekap RT',
      header: ['RT', ...counts],
      rows: report.per_rt.map((row) => [
        row.rt_number,
        row.billable_units,
        row.paid_units,
        row.unpaid_units,
        row.pending_units,
        row.compliance_percent,
      ]),
    },
    {
      title: 'Rekap Blok',
      header: ['RT', 'Blok', ...counts],
      rows: report.per_block.map((row) => [
        row.rt_number,
        row.block_code,
        row.billable_units,
        row.paid_units,
        row.unpaid_units,
        row.pending_units,
        row.compliance_percent,
      ]),
    },
    {
      title: 'Daftar tunggakan',
      header: [
        'Rumah',
        'RT',
        'Penanggung',
        'Bulan',
        'Tunggakan (Rp)',
        'Periode pembayaran terakhir',
      ],
      rows: arrears.map((row) => [
        row.unit_label,
        row.rt_number,
        row.responsible_name,
        row.months_unpaid,
        row.total_arrears,
        row.last_paid_period?.slice(0, 7) ?? '—',
      ]),
    },
  ];
  const filename = `kepatuhan-ipl-${report.period.slice(0, 7)}`;
  await logDataExport(kind === 'excel' ? 'compliance_excel' : 'compliance_pdf', sumSheetRows(sheets));
  if (kind === 'excel') {
    const xlsx = await import('xlsx');
    const book = xlsx.utils.book_new();
    for (const sheet of sheets) {
      xlsx.utils.book_append_sheet(
        book,
        xlsx.utils.aoa_to_sheet([sheet.header, ...sheet.rows]),
        sheet.title,
      );
    }
    xlsx.writeFile(book, `${filename}.xlsx`);
    return;
  }
  const { downloadCompliancePdf } = await import('./CompliancePdf');
  await downloadCompliancePdf(`${filename}.pdf`, report.period, sheets);
}
