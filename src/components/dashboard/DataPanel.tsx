import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Card with a titled header for tables and lists; `flush` lets the body touch the card edges. */
export function DataPanel({
  title,
  description,
  count,
  actions,
  children,
  flush = false,
  headingLevel = 2,
  headingId,
  className,
}: {
  title: string;
  description?: string;
  count?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  flush?: boolean;
  headingLevel?: 2 | 3;
  /** Gives the heading an id and names the section by it, so the panel is a labelled landmark. */
  headingId?: string;
  className?: string;
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <section
      aria-labelledby={headingId}
      className={cn('overflow-hidden rounded-2xl border border-divider bg-surface shadow-sm', className)}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-divider px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <Heading id={headingId} className="flex items-center gap-2 text-base font-bold text-text">
            {title}
            {count !== undefined ? (
              <span className="num rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-semibold text-text-muted">
                {count}
              </span>
            ) : null}
          </Heading>
          {description ? <p className="mt-0.5 text-sm text-text-muted">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </header>
      <div className={flush ? '' : 'p-4 sm:p-5'}>{children}</div>
    </section>
  );
}
