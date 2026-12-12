import type { FinanceReportData } from './api';
import type { ReportKind } from './FinanceReportPdf';

/**
 * Rows leaving the app in a finance report download. The Excel workbook holds every dataset; a PDF holds the
 * dataset of the selected tab only.
 */
export function countFinanceReportRows(data: FinanceReportData, kind?: ReportKind): number {
  const byKind: Record<ReportKind, number> = {
    cash_flow: data.cash_flow.length + data.by_category.length,
    daily_ledger: data.daily_ledger.length,
    ipl_recap: data.ipl_recap.length,
    arrears: data.arrears.length,
    levies_recap: data.levies_recap.length,
  };
  if (kind) return byKind[kind];
  return Object.values(byKind).reduce((total, count) => total + count, 0);
}
