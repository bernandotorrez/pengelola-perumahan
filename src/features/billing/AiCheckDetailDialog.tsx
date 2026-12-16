import { useTranslation } from 'react-i18next';
import { Money } from '@/components/common/Money';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatDateTime } from '@/lib/format';
import { AiCheckBadge } from './AiCheckBadge';
import type { PendingPaymentQueueItem } from './api';

type Check = NonNullable<PendingPaymentQueueItem['ai_check']>;

const asText = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null;

function YesNo({ value }: { value: unknown }) {
  const { t } = useTranslation();
  if (typeof value !== 'boolean') return <>—</>;
  return <>{value ? t('aiCheck.queue.detail.yes') : t('aiCheck.queue.detail.no')}</>;
}

/** What the AI said about one payment proof. Everything it wrote is shown as plain text. */
export function AiCheckDetailDialog({
  check,
  submittedAmount,
  open,
  onClose,
}: {
  check: Check;
  submittedAmount: number;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const result = check.result ?? {};
  const judgement = asText(result.judgement);
  const manipulationReason = asText(result.manipulation_reason);
  const readAmount = typeof result.amount === 'number' ? result.amount : null;

  const facts: Array<[string, React.ReactNode]> = [];
  if (check.result) {
    facts.push([t('aiCheck.queue.detail.isReceipt'), <YesNo key="r" value={result.is_bukti_transfer} />]);
    facts.push([t('aiCheck.queue.detail.isManipulated'), <YesNo key="m" value={result.is_manipulated} />]);
    if (manipulationReason) facts.push([t('aiCheck.queue.detail.manipulationReason'), manipulationReason]);
    facts.push([
      t('aiCheck.queue.read.amount'),
      readAmount === null ? '—' : <Money key="ra" amount={readAmount} />,
    ]);
    facts.push([t('aiCheck.queue.detail.submittedAmount'), <Money key="sa" amount={submittedAmount} />]);
    for (const [key, field] of [
      ['from', 'from'],
      ['to', 'to'],
      ['to_bank', 'to_bank'],
      ['to_account', 'to_account'],
      ['platform', 'platform'],
      ['date', 'transaction_date_ymd'],
      ['note', 'transfer_note'],
    ] as const) {
      const value = asText(result[field]);
      if (value) facts.push([t(`aiCheck.queue.read.${key}`), value]);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('aiCheck.queue.detail.title')}</DialogTitle>
          <DialogDescription>{t('aiCheck.queue.detail.description')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <section className="space-y-1">
            <h3 className="font-semibold text-text">{t('aiCheck.queue.detail.verdict')}</h3>
            <div className="flex flex-wrap items-center gap-2">
              <AiCheckBadge check={check} />
              {check.reason ? <span className="text-text">{check.reason}</span> : null}
            </div>
          </section>

          <section className="space-y-1">
            <h3 className="font-semibold text-text">{t('aiCheck.queue.detail.judgement')}</h3>
            {judgement ? (
              <p className="whitespace-pre-line rounded-xl bg-surface-subtle p-3 text-text">{judgement}</p>
            ) : (
              <p className="text-text-muted">{t('aiCheck.queue.detail.noJudgement')}</p>
            )}
          </section>

          <section className="space-y-1">
            <h3 className="font-semibold text-text">{t('aiCheck.queue.detail.readTitle')}</h3>
            {facts.length > 0 ? (
              <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
                {facts.map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-text-muted">{label}</dt>
                    <dd className="font-medium text-text">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-text-muted">{t('aiCheck.queue.detail.noResult')}</p>
            )}
          </section>

          {check.checked_at ? (
            <p className="text-xs text-text-muted">
              {t('aiCheck.queue.detail.meta', { date: formatDateTime(check.checked_at) })}
              {check.model ? <> <strong className="font-medium">{check.model}</strong></> : null}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" onClick={onClose}>
            {t('common.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
