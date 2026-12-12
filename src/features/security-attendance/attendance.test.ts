import { describe, expect, it } from 'vitest';
import { getCheckInStatus } from './attendance';

describe('getCheckInStatus', () => {
  const shift = '2026-12-11T06:00:00+07:00';

  it.each([
    ['05:44:59', 'too_early'],
    ['05:45:00', 'open'],
    ['06:15:00', 'open'],
    ['06:15:01', 'late'],
    ['06:30:00', 'late'],
    ['06:30:01', 'closed'],
  ])('reports %s as %s for a 06:00 shift', (time, expected) => {
    expect(getCheckInStatus(shift, Date.parse(`2026-12-11T${time}+07:00`))).toBe(expected);
  });
});
