import { formatDate, formatDateTime, formatPeriod } from '@/lib/format';

export interface DateTextProps {
  value: string | Date;
  mode?: 'date' | 'datetime' | 'period';
  timezone?: string;
  className?: string;
}

export function DateText({
  value,
  mode = 'date',
  timezone = 'Asia/Jakarta',
  className,
}: DateTextProps) {
  let formatted: string;
  if (mode === 'period') {
    formatted = formatPeriod(typeof value === 'string' ? value : value.toISOString().slice(0, 10));
  } else if (mode === 'datetime') {
    formatted = formatDateTime(value, timezone);
  } else {
    formatted = formatDate(value, timezone);
  }

  return (
    <time dateTime={typeof value === 'string' ? value : value.toISOString()} className={className}>
      {formatted}
    </time>
  );
}
