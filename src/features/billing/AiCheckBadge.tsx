import { useTranslation } from 'react-i18next';
import { CircleAlert, CircleCheck, Clock, Info, TriangleAlert, type IconComponent } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { PendingPaymentQueueItem } from './api';

type Check = PendingPaymentQueueItem['ai_check'];

interface Look {
  label: string;
  tone: string;
  icon: IconComponent;
}

const NEUTRAL = 'bg-surface-subtle text-text-muted';

function look(check: Check, t: (key: string) => string): Look {
  switch (check?.status) {
    case 'valid':
      return { label: t('aiCheck.badge.valid'), tone: 'bg-success-soft text-success-text', icon: CircleCheck };
    case 'review':
      return { label: t('aiCheck.badge.review'), tone: 'bg-warning-soft text-warning-text', icon: TriangleAlert };
    case 'failed':
      return { label: t('aiCheck.badge.failed'), tone: 'bg-danger-soft text-danger-text', icon: CircleAlert };
    case 'queued':
    case 'running':
      return { label: t('aiCheck.badge.waiting'), tone: NEUTRAL, icon: Clock };
    case 'skipped':
      return { label: t('aiCheck.badge.skipped'), tone: NEUTRAL, icon: Info };
    default:
      return { label: t('aiCheck.badge.none'), tone: NEUTRAL, icon: Info };
  }
}

/** The AI's label for a payment. Icon and text carry the meaning, not the colour alone. */
export function AiCheckBadge({ check }: { check: Check }) {
  const { t } = useTranslation();
  const { label, tone, icon: Icon } = look(check, t);
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold', tone)}>
      <Icon className="size-3.5" aria-hidden="true" />
      {label}
    </span>
  );
}
