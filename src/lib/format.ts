import { id } from 'date-fns/locale/id';
import { formatInTimeZone } from 'date-fns-tz';

const rupiahsFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

export function formatRupiah(amount: number): string {
  return rupiahsFormatter.format(amount);
}

function toDate(ts: string | Date): Date {
  return ts instanceof Date ? ts : new Date(ts);
}

export function formatDate(ts: string | Date, tz = 'Asia/Jakarta'): string {
  return formatInTimeZone(toDate(ts), tz, 'd MMM yyyy', { locale: id });
}

export function formatDateTime(ts: string | Date, tz = 'Asia/Jakarta'): string {
  return formatInTimeZone(toDate(ts), tz, 'd MMM yyyy, HH.mm', { locale: id });
}

export function formatPeriod(period: string): string {
  const isoNoon = period.includes('T') ? period : `${period}T12:00:00Z`;
  return formatInTimeZone(new Date(isoNoon), 'Asia/Jakarta', 'MMMM yyyy', { locale: id });
}
