import { describe, expect, it, vi } from 'vitest';
import { formatIssuePreview, nextIssueDate, todayInJakarta } from './issueSchedule';

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day);

describe('nextIssueDate', () => {
  it('is later this month when the issue day has not come yet', () => {
    expect(nextIssueDate(d(2026, 12, 10), 25)).toEqual(d(2026, 12, 25));
  });

  it('counts the issue day itself as already run (the job runs just after midnight)', () => {
    expect(nextIssueDate(d(2026, 12, 25), 25)).toEqual(d(2027, 1, 25));
  });

  it('rolls over to next month and next year', () => {
    expect(nextIssueDate(d(2026, 12, 31), 1)).toEqual(d(2027, 1, 1));
    expect(nextIssueDate(d(2026, 1, 31), 28)).toEqual(d(2026, 2, 28));
  });

  it('on the 1st the next run is next month', () => {
    expect(nextIssueDate(d(2026, 12, 1), 1)).toEqual(d(2027, 1, 1));
  });

  it('skips this month when its bills are already out (the run would issue nothing)', () => {
    expect(nextIssueDate(d(2026, 12, 10), 25, true)).toEqual(d(2027, 1, 25));
    expect(nextIssueDate(d(2026, 12, 10), 25, false)).toEqual(d(2026, 12, 25));
  });
});

describe('todayInJakarta', () => {
  it('is the calendar day in Jakarta, whatever the browser time zone is', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-24T20:00:00Z')); // already the 25th in Jakarta
    expect(todayInJakarta()).toEqual(d(2026, 12, 25));
    vi.useRealTimers();
  });
});

describe('formatIssuePreview', () => {
  it('names the month, the issue date and the due date', () => {
    expect(formatIssuePreview({ today: d(2026, 12, 10), issueDay: 25, dueDay: 28 })).toBe(
      'Tagihan Desember 2026 terbit otomatis 25 Desember 2026, jatuh tempo 28 Desember 2026.',
    );
  });

  it('points at next month when this month was already issued', () => {
    expect(
      formatIssuePreview({ today: d(2026, 12, 10), issueDay: 25, dueDay: 28, thisMonthIssued: true }),
    ).toBe('Tagihan Januari 2027 terbit otomatis 25 Januari 2027, jatuh tempo 28 Januari 2027.');
  });

  it('moves to the next month once the issue day has passed', () => {
    expect(formatIssuePreview({ today: d(2026, 12, 26), issueDay: 5, dueDay: 10 })).toBe(
      'Tagihan Januari 2027 terbit otomatis 5 Januari 2027, jatuh tempo 10 Januari 2027.',
    );
  });
});
