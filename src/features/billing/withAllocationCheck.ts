import { formatRupiah } from '@/lib/format';
import type { AiCheckSummary } from './api';

/**
 * The AI compares the receipt with the amount the resident sent, so a transfer of Rp 90.000 against a
 * Rp 150.000 bill reads as "valid". Approving it would fail (and a bill is only paid when fully covered), so
 * the label must not say Valid: such a payment becomes a review with the reason spelled out.
 */
export function withAllocationCheck<
  T extends { amount: number; allocations: Array<{ amount: number }>; ai_check: AiCheckSummary | null },
>(item: T): T {
  if (item.ai_check?.status !== 'valid') return item;
  const needed = item.allocations.reduce((sum, a) => sum + a.amount, 0);
  if (needed === 0 || item.amount >= needed) return item;
  return {
    ...item,
    ai_check: {
      ...item.ai_check,
      status: 'review',
      reason: `Nominal transfer ${formatRupiah(item.amount)} kurang dari tagihan yang dipilih ${formatRupiah(needed)}`,
    },
  };
}
