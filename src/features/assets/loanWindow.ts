import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

const LOCAL_INPUT = "yyyy-MM-dd'T'HH:mm";
const DAY_MS = 86_400_000;

/** The latest return a borrower may pick: the start plus the asset's maximum loan days, as a datetime-local value. */
export function latestReturn(from: string, maxDays: number, timezone: string): string {
  if (!from) return '';
  const start = fromZonedTime(from, timezone).getTime();
  if (!Number.isFinite(start)) return '';
  return formatInTimeZone(start + maxDays * DAY_MS, timezone, LOCAL_INPUT);
}

/** Keeps the return date inside [start, latest]: too late is pulled back, not after the start is cleared. */
export function clampReturn(until: string, from: string, maxDays: number, timezone: string): string {
  const latest = latestReturn(from, maxDays, timezone);
  if (!from || !latest) return '';
  if (!until) return until;
  if (until <= from) return '';
  return until > latest ? latest : until;
}
