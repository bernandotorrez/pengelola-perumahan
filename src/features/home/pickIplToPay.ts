export interface IplBillRow {
  amount: number;
  due_date: string;
  status: string;
  period: string | null;
  /** Added by the resident ("bayar di muka"), not issued by the treasurer. */
  is_advance?: boolean;
}

/**
 * The IPL bill the home card shows. The oldest unpaid bill the treasurer issued comes first so arrears are not
 * hidden by a newer one, and a bill the resident added early only after those; a bill opened for a coming month shows up as soon as nothing older is waiting. When nothing is unpaid,
 * this month's bill (paid, or being verified) is shown, and otherwise there is none.
 */
export function pickIplToPay<T extends IplBillRow>(rows: T[], currentPeriod: string): T | null {
  const byPeriod = (a: T, b: T) => (a.period ?? '').localeCompare(b.period ?? '');
  const unpaid = rows.filter((r) => r.status === 'unpaid');
  const issued = unpaid.filter((r) => !r.is_advance).sort(byPeriod);
  const early = unpaid.filter((r) => r.is_advance).sort(byPeriod);
  return issued[0] ?? early[0] ?? rows.find((r) => r.period === currentPeriod) ?? null;
}
