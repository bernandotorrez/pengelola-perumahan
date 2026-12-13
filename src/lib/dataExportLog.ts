import { supabase } from '@/lib/supabase';

/** Mirrors the allow-list in public.log_data_export(). */
export type DataExportKind =
  | 'residents_excel'
  | 'finance_excel'
  | 'finance_pdf'
  | 'compliance_excel'
  | 'compliance_pdf'
  | 'attendance_excel';

const MAX_LOGGED_ROWS = 1_000_000;

export function normalizeExportRowCount(rowCount: number): number {
  if (!Number.isFinite(rowCount)) return 0;
  return Math.min(Math.max(Math.trunc(rowCount), 0), MAX_LOGGED_ROWS);
}

export function sumSheetRows(sheets: ReadonlyArray<{ rows: readonly unknown[] }>): number {
  return sheets.reduce((total, sheet) => total + sheet.rows.length, 0);
}

/**
 * Reports a bulk export so unusual volumes show up in the security alerts (docs/05 §10).
 * The export itself runs in the browser and must never fail because the log call did, so errors are swallowed:
 * the log is a detection aid, not an access control.
 */
export async function logDataExport(kind: DataExportKind, rowCount: number): Promise<void> {
  try {
    await supabase.rpc('log_data_export', {
      p_kind: kind,
      p_row_count: normalizeExportRowCount(rowCount),
    });
  } catch {
    // Intentionally ignored, see above.
  }
}
