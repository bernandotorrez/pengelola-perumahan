import type { ReactNode } from 'react';
import type { IconComponent } from '@/components/icons';
import { cn } from '@/lib/utils';

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

const TONE: Record<Tone, string> = {
  neutral: 'bg-action-soft text-action-soft-text',
  success: 'bg-success-soft text-success-text',
  warning: 'bg-warning-soft text-warning-text',
  danger: 'bg-danger-soft text-danger-text',
  info: 'bg-info-soft text-info-text',
};

export interface StatCardProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: IconComponent;
  tone?: Tone;
  className?: string;
}

/** KPI tile: label, large figure, optional hint and a tinted icon chip. */
export function StatCard({ label, value, hint, icon: Icon, tone = 'neutral', className }: StatCardProps) {
  return (
    <div
      className={cn(
        'flex items-start justify-between gap-3 rounded-2xl border border-divider bg-surface p-3.5 shadow-sm sm:p-5',
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-medium text-text-muted">{label}</p>
        <p className="num text-[clamp(1.0625rem,5.2vw,1.75rem)] leading-tight font-extrabold tracking-tight whitespace-nowrap text-text">
          {value}
        </p>
        {hint ? <p className="text-xs text-text-muted">{hint}</p> : null}
      </div>
      {Icon ? (
        <span
          aria-hidden="true"
          className={cn('flex size-11 shrink-0 items-center justify-center rounded-2xl max-sm:hidden', TONE[tone])}
        >
          <Icon className="size-6" />
        </span>
      ) : null}
    </div>
  );
}

export function StatGrid({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4', className)}>{children}</div>
  );
}
