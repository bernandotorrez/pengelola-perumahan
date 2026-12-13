import { useId, useState, type ReactNode } from 'react';
import { Table2, ChartColumn } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { scrollRegionProps } from './scrollRegion';

/** Categorical chart colours from the verified palette (docs/03 §2.5); they follow light/dark mode. */
export const CHART_COLORS = [
  'var(--wk-chart-1)',
  'var(--wk-chart-2)',
  'var(--wk-chart-3)',
  'var(--wk-chart-4)',
  'var(--wk-chart-5)',
  'var(--wk-chart-6)',
] as const;

interface ChartCardProps {
  title: string;
  /** One-sentence text summary of what the chart shows (read by screen readers, WCAG 1.1.1). */
  summary: string;
  /** The chart itself, sized by the card (height is fixed by `chartHeight`). */
  chart: ReactNode;
  /** The same data as a real table (always rendered when "Lihat sebagai tabel" is chosen). */
  table: ReactNode;
  tableLabel: string;
  actions?: ReactNode;
  chartHeight?: number;
  className?: string;
  emptyMessage?: string;
  isEmpty?: boolean;
}

/**
 * Card for an analytics chart. Every chart gets a text summary and a table alternative, never colour
 * alone (docs/03 §2.5), and the toggle is a normal button.
 */
export function ChartCard({
  title,
  summary,
  chart,
  table,
  tableLabel,
  actions,
  chartHeight = 220,
  className,
  emptyMessage,
  isEmpty = false,
}: ChartCardProps) {
  const [asTable, setAsTable] = useState(false);
  const figureId = useId();
  return (
    <figure
      aria-labelledby={`${figureId}-title`}
      aria-describedby={`${figureId}-summary`}
      className={cn('overflow-hidden rounded-2xl border border-divider bg-surface shadow-sm', className)}
    >
      <figcaption className="flex flex-wrap items-start justify-between gap-3 border-b border-divider px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <h3 id={`${figureId}-title`} className="text-base font-bold text-text">
            {title}
          </h3>
          <p id={`${figureId}-summary`} className="mt-0.5 text-sm text-text-muted">
            {summary}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {actions}
          {!isEmpty ? (
            <Button type="button" size="sm" variant="outline" onClick={() => setAsTable((v) => !v)}>
              {asTable ? (
                <ChartColumn className="size-4" aria-hidden="true" />
              ) : (
                <Table2 className="size-4" aria-hidden="true" />
              )}
              <span>{asTable ? 'Lihat sebagai grafik' : 'Lihat sebagai tabel'}</span>
            </Button>
          ) : null}
        </div>
      </figcaption>
      <div className="p-4 sm:p-5">
        {isEmpty ? (
          <p className="py-8 text-center text-sm text-text-muted">{emptyMessage ?? 'Belum ada data.'}</p>
        ) : asTable ? (
          <div {...scrollRegionProps(tableLabel)}>{table}</div>
        ) : (
          <div style={{ height: chartHeight }} className="w-full" aria-hidden="true">
            {chart}
          </div>
        )}
      </div>
    </figure>
  );
}
