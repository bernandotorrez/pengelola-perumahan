export interface IplBillRow {
  amount: number;
  due_date: string;
  status: string;
  period: string | null;
}

/**
 * The IPL bill the home card shows. The oldest unpaid bill comes first so arrears are not hidden by a newer
 * one; a bill opened for a coming month shows up as soon as nothing older is waiting. When nothing is unpaid,
 * this month's bill (paid, or being verified) is shown, and otherwise there is none.
 */
export function pickIplToPay<T extends IplBillRow>(rows: T[], currentPeriod: string): T | null {
  const unpaid = rows
    .filter((r) => r.status === 'unpaid')
    .sort((a, b) => (a.period ?? '').localeCompare(b.period ?? ''));
  return unpaid[0] ?? rows.find((r) => r.period === currentPeriod) ?? null;
}
