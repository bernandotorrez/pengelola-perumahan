import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import type { EventRow } from './api';

export const DEFAULT_EVENT_TIMEZONE = 'Asia/Jakarta';

export function localDate(value: string | Date, timezone: string) {
  return formatInTimeZone(value, timezone, 'yyyy-MM-dd');
}

export function localDateTime(value: string, timezone: string) {
  return formatInTimeZone(value, timezone, "yyyy-MM-dd'T'HH:mm");
}

export function localToIso(value: string, timezone: string) {
  return fromZonedTime(value, timezone).toISOString();
}

export function shiftMonth(month: string, offset: number) {
  const first = new Date(month + '-01T00:00:00Z');
  first.setUTCMonth(first.getUTCMonth() + offset);
  return first.toISOString().slice(0, 7);
}

export function calendarDays(month: string) {
  const first = new Date(month + '-01T00:00:00Z');
  const offset = (first.getUTCDay() + 6) % 7;
  const next = new Date(shiftMonth(month, 1) + '-01T00:00:00Z');
  const count = Math.ceil(((next.getTime() - first.getTime()) / 86_400_000 + offset) / 7) * 7;
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(first);
    date.setUTCDate(1 - offset + index);
    return date.toISOString().slice(0, 10);
  });
}

function escapeText(value: string) {
  return value
    .replaceAll('\\', '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/([;,])/g, '\\$1');
}

function foldLine(line: string) {
  const encoder = new TextEncoder();
  let result = '';
  let bytes = 0;
  for (const char of line) {
    const length = encoder.encode(char).length;
    if (bytes + length > 75) {
      result += '\r\n ';
      bytes = 1;
    }
    result += char;
    bytes += length;
  }
  return result;
}

function calendarTimestamp(value: string) {
  return new Date(value).toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z';
}

export function buildEventCalendar(
  event: Pick<
    EventRow,
    'id' | 'title' | 'start_at' | 'end_at' | 'updated_at' | 'location' | 'description_md' | 'status'
  >,
) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SatuPagar//Kegiatan//ID',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:' + event.id + '@satupagar',
    'DTSTAMP:' + calendarTimestamp(event.updated_at),
    'DTSTART:' + calendarTimestamp(event.start_at),
    'DTEND:' + calendarTimestamp(event.end_at),
    'SUMMARY:' + escapeText(event.title),
    ...(event.location ? ['LOCATION:' + escapeText(event.location)] : []),
    ...(event.description_md ? ['DESCRIPTION:' + escapeText(event.description_md)] : []),
    'STATUS:' + (event.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(foldLine)
    .join('\r\n');
}

export function downloadEventCalendar(event: EventRow) {
  const uri = URL.createObjectURL(
    new Blob([buildEventCalendar(event)], { type: 'text/calendar;charset=utf-8' }),
  );
  const anchor = document.createElement('a');
  anchor.href = uri;
  anchor.download = 'kegiatan-' + event.id + '.ics';
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(uri), 1_000);
}
