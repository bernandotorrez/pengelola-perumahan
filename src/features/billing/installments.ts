// Pure helpers for paying a bill in installments (D60, T1.36). Money is whole rupiah (bigint on the server).

export type InstallmentMode = 'full' | 'flexible' | 'fixed';

export interface InstallmentSettings {
  enabled: boolean;
  minAmount: number;
  maxCount: number;
}

export type AmountCheck = 'ok' | 'invalid' | 'above_remaining' | 'below_minimum';

/** What is still owed on a bill: its amount minus what approved payments already covered. */
export function billRemaining(bill: { amount: number; paid_amount?: number | null }): number {
  return bill.amount - (bill.paid_amount ?? 0);
}

/**
 * Amount of one part when the resident splits the remaining balance into `count` parts: equal parts rounded
 * down, never below the minimum and never above what is left. The last part always settles the exact rest.
 */
export function fixedPartAmount(remaining: number, count: number, minAmount: number): number {
  if (remaining <= 0 || count < 2) return Math.max(remaining, 0);
  const part = Math.floor(remaining / count);
  return Math.min(Math.max(part, minAmount), remaining);
}

/** An installment must be a whole amount, at most the remaining balance, and at least the minimum unless it settles the bill. */
export function checkInstallmentAmount(
  amount: number | null,
  remaining: number,
  minAmount: number,
): AmountCheck {
  if (amount === null || !Number.isInteger(amount) || amount < 1) return 'invalid';
  if (amount > remaining) return 'above_remaining';
  if (amount < remaining && amount < minAmount) return 'below_minimum';
  return 'ok';
}

/** Shortcut amounts for the flexible mode: everything left, or half of it (when half still meets the minimum). */
export function quickAmounts(remaining: number, minAmount: number): { full: number; half: number | null } {
  const half = Math.floor(remaining / 2);
  return { full: remaining, half: half >= minAmount && half >= 1 && half < remaining ? half : null };
}

export interface AllocationRow {
  billId: string;
  amount: number | null;
}

export interface OpenBill {
  id: string;
  /** What is still owed on the bill when this payment is not counted. */
  remaining: number;
}

export type AllocationProblem =
  | 'empty'
  | 'duplicate'
  | 'invalid_amount'
  | 'above_remaining'
  | 'above_payment';

/**
 * Checks the treasurer's allocation of one payment over months: at least one row, each month once, each amount a
 * whole number of at least 1 and no more than that month still owes, and in total no more than was paid.
 */
export function validateAllocationRows(
  rows: AllocationRow[],
  bills: OpenBill[],
  paymentAmount: number,
): AllocationProblem | null {
  if (rows.length === 0) return 'empty';
  const ids = new Set(rows.map((r) => r.billId));
  if (ids.size !== rows.length) return 'duplicate';
  let total = 0;
  for (const row of rows) {
    if (row.amount === null || !Number.isInteger(row.amount) || row.amount < 1) return 'invalid_amount';
    const bill = bills.find((b) => b.id === row.billId);
    if (!bill || row.amount > bill.remaining) return 'above_remaining';
    total += row.amount;
  }
  return total > paymentAmount ? 'above_payment' : null;
}
