import { formatInTimeZone } from 'date-fns-tz';

const monthYear = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' });

/** Today's calendar day in Jakarta (what the daily job sees), as a local-midnight Date. */
export function todayInJakarta(): Date {
  const [y = 1970, m = 1, d = 1] = formatInTimeZone(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd')
    .split('-')
    .map(Number);
  return new Date(y, m - 1, d);
}

/**
 * The next date, strictly after `today`, on which the automatic issue will actually issue bills.
 * The job runs just after midnight, so on the issue day itself it has already run. When this month's
 * bills are already out, a run later this month would issue nothing, so the next real one is next month.
 */
export function nextIssueDate(today: Date, issueDay: number, thisMonthIssued = false): Date {
  const thisMonth = new Date(today.getFullYear(), today.getMonth(), issueDay);
  return issueDay > today.getDate() && !thisMonthIssued
    ? thisMonth
    : new Date(today.getFullYear(), today.getMonth() + 1, issueDay);
}

/** "Tagihan Januari 2027 terbit otomatis 25 Januari 2027, jatuh tempo 28 Januari 2027." */
export function formatIssuePreview(input: {
  today: Date;
  issueDay: number;
  dueDay: number;
  thisMonthIssued?: boolean;
}): string {
  const issue = nextIssueDate(input.today, input.issueDay, input.thisMonthIssued);
  const period = monthYear.format(issue);
  return `Tagihan ${period} terbit otomatis ${issue.getDate()} ${period}, jatuh tempo ${input.dueDay} ${period}.`;
}

export function formatMonthYear(date: Date): string {
  return monthYear.format(date);
}
