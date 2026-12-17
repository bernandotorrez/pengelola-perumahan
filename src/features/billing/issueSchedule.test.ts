import { describe, expect, it, vi } from 'vitest';
import { candidatePeriod, formatIssuePreview, nextIssueDate, todayInJakarta } from './issueSchedule';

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

describe('bills opened before the month (issue day after the due day)', () => {
  it('names next month as the bill month and its due day', () => {
    expect(formatIssuePreview({ today: d(2026, 12, 10), issueDay: 26, dueDay: 1 })).toBe(
      'Tagihan Januari 2027 terbit otomatis 26 Desember 2026, jatuh tempo 1 Januari 2027.',
    );
  });

  it('keeps the same month when the issue day is on or before the due day', () => {
    expect(formatIssuePreview({ today: d(2026, 12, 10), issueDay: 10, dueDay: 10 })).toBe(
      'Tagihan Januari 2027 terbit otomatis 10 Januari 2027, jatuh tempo 10 Januari 2027.',
    );
  });

  it('crosses the year end in both directions', () => {
    expect(formatIssuePreview({ today: d(2026, 12, 28), issueDay: 26, dueDay: 1 })).toBe(
      'Tagihan Februari 2027 terbit otomatis 26 Januari 2027, jatuh tempo 1 Februari 2027.',
    );
  });

  it('candidatePeriod is the month the next run on the issue day would bill', () => {
    expect(candidatePeriod(d(2026, 12, 10), 26, 1)).toEqual(d(2027, 1, 1));
    expect(candidatePeriod(d(2026, 12, 10), 25, 28)).toEqual(d(2026, 12, 1));
    expect(candidatePeriod(d(2026, 12, 10), 10, 10)).toEqual(d(2026, 12, 1));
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
