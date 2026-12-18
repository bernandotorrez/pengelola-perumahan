import {
  CircleAlert,
  CircleCheck,
  CircleSlash,
  CircleX,
  Clock,
  HandHeart,
  Hourglass,
  Info,
  LogOut,
  Siren,
  type LucideIcon,
} from '@/components/icons';
import { Chip } from '@heroui/react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

export type StatusDomain =
  | 'loan'
  | 'bill'
  | 'payment'
  | 'household'
  | 'report'
  | 'panic'
  | 'visitor'
  | 'cash_tx'
  | 'publish'
  | 'business'
  | 'facility'
  | 'ticket'
  | 'priority'
  | 'vendor'
  | 'contract'
  | 'estate'
  | 'resident_activation';

type Tone = 'danger' | 'warning' | 'success' | 'info' | 'neutral' | 'panic';

// Tone classes pin the verified foreground/background pairs from docs/03-design-system.md §2.1
// so every badge keeps at least 4.5:1 contrast regardless of HeroUI's default chip colors.
const TONE_CLASSES: Record<Tone, string> = {
  danger: 'bg-danger-soft text-danger-text',
  warning: 'bg-warning-soft text-warning-text',
  success: 'bg-success-soft text-success-text',
  info: 'bg-info-soft text-info-text',
  neutral: 'bg-surface-subtle text-text-muted border border-divider',
  panic: 'bg-panic text-white font-bold',
};

const CHIP_COLOR: Record<Tone, 'danger' | 'warning' | 'success' | 'accent' | 'default'> = {
  danger: 'danger',
  warning: 'warning',
  success: 'success',
  info: 'accent',
  neutral: 'default',
  panic: 'danger',
};

const STATUS_MAP: Record<string, { tone: Tone; icon: LucideIcon }> = {
  'resident_activation.pending': { tone: 'warning', icon: Clock },
  'resident_activation.expired': { tone: 'danger', icon: CircleAlert },
  'loan.requested': { tone: 'warning', icon: Clock },
  'loan.approved': { tone: 'success', icon: CircleCheck },
  'loan.borrowed': { tone: 'info', icon: Info },
  'loan.returned': { tone: 'success', icon: CircleCheck },
  'loan.rejected': { tone: 'danger', icon: CircleX },
  'loan.cancelled': { tone: 'neutral', icon: CircleSlash },
  'loan.overdue': { tone: 'danger', icon: CircleAlert },

  'bill.unpaid': { tone: 'danger', icon: CircleAlert },
  'bill.pending_verification': { tone: 'warning', icon: Clock },
  'bill.paid': { tone: 'success', icon: CircleCheck },
  'bill.waiver_pending': { tone: 'warning', icon: Hourglass },
  'bill.waived': { tone: 'info', icon: HandHeart },
  'bill.cancelled': { tone: 'neutral', icon: CircleSlash },
  'bill.installment': { tone: 'info', icon: Clock },

  'payment.pending': { tone: 'warning', icon: Clock },
  'payment.approved': { tone: 'success', icon: CircleCheck },
  'payment.rejected': { tone: 'danger', icon: CircleX },
  'payment.cancelled': { tone: 'neutral', icon: CircleSlash },

  'household.pending_verification': { tone: 'warning', icon: Clock },
  'household.verified': { tone: 'success', icon: CircleCheck },
  'household.rejected': { tone: 'danger', icon: CircleX },
  'household.moved_out': { tone: 'neutral', icon: LogOut },

  'report.new': { tone: 'info', icon: Info },
  'report.in_progress': { tone: 'warning', icon: Clock },
  'report.resolved': { tone: 'success', icon: CircleCheck },
  'report.rejected': { tone: 'neutral', icon: CircleSlash },

  'panic.active': { tone: 'panic', icon: Siren },
  'panic.acknowledged': { tone: 'warning', icon: Clock },
  'panic.resolved': { tone: 'success', icon: CircleCheck },
  'panic.false_alarm': { tone: 'neutral', icon: CircleSlash },
  'panic.cancelled': { tone: 'neutral', icon: CircleSlash },

  'visitor.awaiting_host': { tone: 'warning', icon: Clock },
  'visitor.checked_in': { tone: 'success', icon: CircleCheck },
  'visitor.checked_out': { tone: 'neutral', icon: CircleSlash },
  'visitor.denied': { tone: 'danger', icon: CircleX },

  'cash_tx.pending_approval': { tone: 'warning', icon: Clock },
  'cash_tx.posted': { tone: 'success', icon: CircleCheck },
  'cash_tx.rejected': { tone: 'danger', icon: CircleX },
  'cash_tx.void': { tone: 'neutral', icon: CircleSlash },

  'business.draft': { tone: 'neutral', icon: CircleSlash },
  'business.pending_review': { tone: 'warning', icon: Clock },
  'business.active': { tone: 'success', icon: CircleCheck },
  'business.rejected': { tone: 'danger', icon: CircleX },
  'business.inactive': { tone: 'neutral', icon: CircleSlash },

  'facility.good': { tone: 'success', icon: CircleCheck },
  'facility.needs_attention': { tone: 'warning', icon: CircleAlert },
  'facility.broken': { tone: 'danger', icon: CircleX },

  'ticket.open': { tone: 'info', icon: Info },
  'ticket.scheduled': { tone: 'info', icon: Clock },
  'ticket.in_progress': { tone: 'warning', icon: Hourglass },
  'ticket.done': { tone: 'success', icon: CircleCheck },
  'ticket.cancelled': { tone: 'neutral', icon: CircleSlash },

  'priority.low': { tone: 'neutral', icon: Info },
  'priority.medium': { tone: 'info', icon: Info },
  'priority.high': { tone: 'warning', icon: CircleAlert },
  'priority.urgent': { tone: 'danger', icon: Siren },

  'vendor.active': { tone: 'success', icon: CircleCheck },
  'vendor.inactive': { tone: 'neutral', icon: CircleSlash },
  'vendor.blocked': { tone: 'danger', icon: CircleX },

  'contract.draft': { tone: 'neutral', icon: CircleSlash },
  'contract.active': { tone: 'success', icon: CircleCheck },
  'contract.expired': { tone: 'danger', icon: CircleAlert },
  'contract.terminated': { tone: 'neutral', icon: CircleSlash },

  'estate.active': { tone: 'success', icon: CircleCheck },
  'estate.inactive': { tone: 'neutral', icon: CircleSlash },

  'publish.draft': { tone: 'neutral', icon: CircleSlash },
  'publish.pending_approval': { tone: 'warning', icon: Clock },
  'publish.scheduled': { tone: 'info', icon: Clock },
  'publish.published': { tone: 'success', icon: CircleCheck },
  'publish.archived': { tone: 'neutral', icon: CircleSlash },
};

export interface StatusBadgeProps {
  domain: StatusDomain;
  value: string;
  className?: string;
}

export function StatusBadge({ domain, value, className }: StatusBadgeProps) {
  const { t } = useTranslation();
  const key = `${domain}.${value}`;
  const entry = STATUS_MAP[key] ?? { tone: 'neutral' as Tone, icon: Info };
  const Icon = entry.icon;
  const label = t(`status.${key}`, value);

  return (
    <Chip
      variant="soft"
      size="md"
      color={CHIP_COLOR[entry.tone]}
      className={cn(
        'min-h-[26px] gap-1.5 rounded-full px-2.5 text-xs font-semibold',
        TONE_CLASSES[entry.tone],
        className,
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </Chip>
  );
}
