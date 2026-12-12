import { Alert as HeroAlert } from '@heroui/react';
import type { HTMLAttributes, ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from '@/components/icons';
import { cn } from '@/lib/utils';

type AlertVariant = 'info' | 'success' | 'warning' | 'danger';

const TONE: Record<AlertVariant, string> = {
  info: 'border-info-solid/30 bg-info-soft text-info-text',
  success: 'border-success-solid/30 bg-success-soft text-success-text',
  warning: 'border-warning-solid/30 bg-warning-soft text-warning-text',
  danger: 'border-danger-solid/30 bg-danger-soft text-danger-text',
};

const HERO_STATUS = {
  info: 'accent',
  success: 'success',
  warning: 'warning',
  danger: 'danger',
} as const;

const ICONS = {
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleAlert,
} as const;

export interface AlertProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  variant?: AlertVariant | null;
  title?: string;
  action?: ReactNode;
}

export function Alert({ variant = 'info', title, action, children, className, ...props }: AlertProps) {
  const resolved: AlertVariant = variant ?? 'info';
  const Icon = ICONS[resolved];
  return (
    <HeroAlert
      status={HERO_STATUS[resolved]}
      role={resolved === 'danger' ? 'alert' : 'status'}
      className={cn('gap-3 border shadow-none', TONE[resolved], className)}
      {...props}
    >
      <HeroAlert.Indicator className="text-current">
        <Icon className="size-5" aria-hidden="true" />
      </HeroAlert.Indicator>
      <HeroAlert.Content className="min-w-0 space-y-1">
        {title ? <HeroAlert.Title className="font-semibold text-current">{title}</HeroAlert.Title> : null}
        <div className="text-sm text-current">{children}</div>
        {action ? <div className="pt-1">{action}</div> : null}
      </HeroAlert.Content>
    </HeroAlert>
  );
}
