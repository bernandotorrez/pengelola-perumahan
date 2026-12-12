import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Toolbar card above a data panel: filter controls on the left, actions on the right. */
export function FilterBar({
  children,
  actions,
  label,
  className,
}: {
  children: ReactNode;
  actions?: ReactNode;
  /** Accessible name of the search/filter region. */
  label?: string;
  className?: string;
}) {
  return (
    <section
      aria-label={label}
      className={cn(
        'flex flex-col gap-3 rounded-2xl border border-divider bg-surface p-3 shadow-sm sm:p-4 lg:flex-row lg:items-end',
        className,
      )}
    >
      <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
        {children}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </section>
  );
}
