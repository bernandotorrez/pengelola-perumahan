import { cva, type VariantProps } from 'class-variance-authority';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

const alertVariants = cva('flex gap-3 rounded-[14px] border p-4 text-sm', {
  variants: {
    variant: {
      info: 'border-info-solid/30 bg-info-soft text-info-text',
      success: 'border-success-solid/30 bg-success-soft text-success-text',
      warning: 'border-warning-solid/30 bg-warning-soft text-warning-text',
      danger: 'border-danger-solid/30 bg-danger-soft text-danger-text',
    },
  },
  defaultVariants: {
    variant: 'info',
  },
});

const icons = {
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  danger: CircleAlert,
} as const;

export interface AlertProps
  extends HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof alertVariants> {
  title?: string;
  action?: ReactNode;
}

export function Alert({
  variant = 'info',
  title,
  action,
  children,
  className,
  ...props
}: AlertProps) {
  const Icon = icons[variant ?? 'info'];
  return (
    <div
      role={variant === 'danger' ? 'alert' : 'status'}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div>{children}</div>
        {action ? <div className="pt-1">{action}</div> : null}
      </div>
    </div>
  );
}
