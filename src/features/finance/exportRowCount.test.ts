import { describe, expect, it } from 'vitest';
import type { FinanceReportData } from './api';
import { countFinanceReportRows } from './exportRowCount';

const rows = (count: number) => Array.from({ length: count }, () => ({}));
const report = {
  cash_flow: rows(2),
  by_category: rows(3),
  daily_ledger: rows(10),
  ipl_recap: rows(4),
  arrears: rows(5),
  levies_recap: rows(1),
} as unknown as FinanceReportData;

describe('countFinanceReportRows', () => {
  it('counts every dataset for the Excel workbook', () => {
    expect(countFinanceReportRows(report)).toBe(25);
  });

  it('counts only the selected dataset for a PDF', () => {
    expect(countFinanceReportRows(report, 'daily_ledger')).toBe(10);
    expect(countFinanceReportRows(report, 'cash_flow')).toBe(5);
    expect(countFinanceReportRows(report, 'levies_recap')).toBe(1);
  });
});
