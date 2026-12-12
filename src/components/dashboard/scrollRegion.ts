import { cn } from '@/lib/utils';

/**
 * Props for a horizontally scrollable table wrapper. A scroll container must be reachable
 * by keyboard (WCAG 2.1.1) and named, so it is a focusable labelled region.
 */
export function scrollRegionProps(label: string, className?: string) {
  return {
    role: 'region' as const,
    tabIndex: 0,
    'aria-label': label,
    className: cn('sp-table-wrap sp-focus', className),
  };
}
