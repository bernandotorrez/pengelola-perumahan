import { useTranslation } from 'react-i18next';
import { PAGE_SIZES, totalPages } from '@/lib/pagination';
import { cn } from '@/lib/utils';

export interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  loading?: boolean;
}

/** First, last, and the current page with its neighbours; gaps become an ellipsis. */
function pageItems(page: number, last: number): Array<number | 'gap-start' | 'gap-end'> {
  if (last <= 7) return Array.from({ length: last }, (_, i) => i + 1);
  const wanted = new Set([1, last, page - 1, page, page + 1].filter((p) => p >= 1 && p <= last));
  const sorted = [...wanted].sort((a, b) => a - b);
  const items: Array<number | 'gap-start' | 'gap-end'> = [];
  sorted.forEach((p, index) => {
    const previous = sorted[index - 1];
    if (previous !== undefined && p - previous > 1) items.push(index <= 2 ? 'gap-start' : 'gap-end');
    items.push(p);
  });
  return items;
}

// Unavailable buttons use aria-disabled, not the disabled attribute: a disabled button that has focus drops it,
// which would send a keyboard user back to the top of the page every time a page loads.
const button =
  'sp-focus inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border px-3 text-sm font-medium transition-colors aria-disabled:cursor-not-allowed aria-disabled:opacity-50';

export function PaginationBar({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  loading = false,
}: PaginationBarProps) {
  const { t } = useTranslation();
  if (total === 0) return null;

  const last = totalPages(total, pageSize);
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <div className="flex flex-col gap-3 border-t border-divider px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-text-muted" aria-live="polite">
        {t('pagination.summary', { from, to, total })}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-text-muted">
          <span>{t('pagination.perPage')}</span>
          <select
            className="sp-field min-h-[44px]"
            aria-label={t('pagination.perPage')}
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
        <nav aria-label={t('pagination.nav')} className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            className={cn(button, 'border-border-control bg-surface text-text hover:bg-surface-subtle')}
            aria-disabled={loading || page <= 1 || undefined}
            onClick={() => {
              if (!loading && page > 1) onPageChange(page - 1);
            }}
          >
            {t('pagination.previous')}
          </button>
          {pageItems(page, last).map((item) =>
            typeof item === 'number' ? (
              <button
                key={item}
                type="button"
                aria-label={t('pagination.pageN', { n: item })}
                aria-current={item === page ? 'page' : undefined}
                className={cn(
                  button,
                  item === page
                    ? 'border-action bg-action text-on-action'
                    : 'border-border-control bg-surface text-text hover:bg-surface-subtle',
                )}
                aria-disabled={loading || undefined}
                onClick={() => {
                  if (!loading) onPageChange(item);
                }}
              >
                {item}
              </button>
            ) : (
              <span key={item} aria-hidden="true" className="px-1 text-text-muted">
                …
              </span>
            ),
          )}
          <button
            type="button"
            className={cn(button, 'border-border-control bg-surface text-text hover:bg-surface-subtle')}
            aria-disabled={loading || page >= last || undefined}
            onClick={() => {
              if (!loading && page < last) onPageChange(page + 1);
            }}
          >
            {t('pagination.next')}
          </button>
        </nav>
      </div>
    </div>
  );
}
