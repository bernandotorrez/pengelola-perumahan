import { formatRupiah } from '@/lib/format';
import { cn } from '@/lib/utils';

export function Money({ amount, className }: { amount: number; className?: string }) {
  return <span className={cn('num', className)}>{formatRupiah(amount)}</span>;
}
