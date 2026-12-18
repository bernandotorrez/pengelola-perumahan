import { useTranslation } from 'react-i18next';
import { formatRupiah } from '@/lib/format';

/** How much of a bill has been paid, as a bar plus the same facts in words (never colour alone). */
export function InstallmentProgress({ amount, paid }: { amount: number; paid: number }) {
  const { t } = useTranslation();
  const percent = amount > 0 ? Math.min(Math.round((paid * 100) / amount), 100) : 0;
  return (
    <div className="mt-1.5 space-y-1">
      <div
        role="progressbar"
        aria-label={t('installments.progressLabel')}
        aria-valuemin={0}
        aria-valuemax={amount}
        aria-valuenow={paid}
        aria-valuetext={t('installments.progress', {
          paid: formatRupiah(paid),
          total: formatRupiah(amount),
          remaining: formatRupiah(amount - paid),
        })}
        className="h-2 w-full max-w-[16rem] overflow-hidden rounded-full bg-surface-subtle"
      >
        <div className="h-full rounded-full bg-action" style={{ width: `${percent}%` }} />
      </div>
      <p className="num text-sm text-text-muted">
        {t('installments.progress', {
          paid: formatRupiah(paid),
          total: formatRupiah(amount),
          remaining: formatRupiah(amount - paid),
        })}
      </p>
    </div>
  );
}
