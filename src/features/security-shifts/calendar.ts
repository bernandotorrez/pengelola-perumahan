import { addDays, addMonths, differenceInCalendarDays, endOfMonth, format, parseISO, startOfMonth } from 'date-fns';
import type { RosterShift } from './api';

export function localDate(date: Date) {
  return format(date, 'yyyy-MM-dd');
}

export function getRosterRange(month: Date) {
  return { from: addDays(startOfMonth(month), -2), to: addDays(endOfMonth(month), 2) };
}

export function getCopyDates(target: string, period: 'week' | 'month') {
  const date = parseISO(target);
  if (period === 'week') {
    return { p_from_start: localDate(addDays(date, -7)), p_from_end: localDate(addDays(date, -1)), p_to_start: target };
  }

  const sourceMonth = addMonths(startOfMonth(date), -1);
  const days = Math.min(
    differenceInCalendarDays(endOfMonth(sourceMonth), sourceMonth),
    differenceInCalendarDays(endOfMonth(date), date),
  );
  return {
    p_from_start: localDate(sourceMonth),
    p_from_end: localDate(addDays(sourceMonth, days)),
    p_to_start: target,
  };
}

export function findConsecutiveShifts(shifts: RosterShift[]) {
  const marked = new Set<string>();
  const byOfficer = new Map<string, RosterShift[]>();
  for (const shift of shifts) {
    const officerShifts = byOfficer.get(shift.user_id);
    if (officerShifts) officerShifts.push(shift);
    else byOfficer.set(shift.user_id, [shift]);
  }

  for (const officerShifts of byOfficer.values()) {
    const ordered = officerShifts
      .map((shift) => ({ shift, start: Date.parse(shift.start_at), end: Date.parse(shift.end_at) }))
      .sort((left, right) => left.start - right.start);
    let previousPrevious: (typeof ordered)[number] | undefined;
    let previous: (typeof ordered)[number] | undefined;

    for (const current of ordered) {
      if (previousPrevious && previous
        && previousPrevious.end === previous.start && previous.end === current.start) {
        marked.add(previousPrevious.shift.shift_id);
        marked.add(previous.shift.shift_id);
        marked.add(current.shift.shift_id);
      }
      previousPrevious = previous;
      previous = current;
    }
  }

  return marked;
}
