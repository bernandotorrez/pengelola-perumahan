import { describe, expect, it } from 'vitest';
import { buildEventCalendar, calendarDays } from './calendar';

describe('event calendar', () => {
  it('starts the grid on Monday and includes all dates in February 2028', () => {
    const days = calendarDays('2028-02');
    expect(days[0]).toBe('2028-01-31');
    expect(days).toContain('2028-02-29');
    expect(days.length % 7).toBe(0);
  });

  it('encodes a calendar entry in UTC and escapes user text', () => {
    const text = buildEventCalendar({
      id: 'example',
      title: 'Rapat, RT; 03',
      start_at: '2026-12-12T08:00:00+07:00',
      end_at: '2026-12-12T09:00:00+07:00',
      updated_at: '2026-12-10T00:00:00Z',
      location: 'Balai\nWarga',
      description_md: 'A'.repeat(110),
      status: 'scheduled',
    });
    expect(text).toContain('DTSTART:20261212T010000Z\r\n');
    expect(text).toContain('SUMMARY:Rapat\\, RT\\; 03\r\n');
    expect(text).toContain('LOCATION:Balai\\nWarga\r\n');
    expect(
      Math.max(...text.split('\r\n').map((line) => new TextEncoder().encode(line).length)),
    ).toBeLessThanOrEqual(75);
  });
});
