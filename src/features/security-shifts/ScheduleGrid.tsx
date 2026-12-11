/* eslint jsx-a11y/no-noninteractive-tabindex: ["error", { "roles": ["region"] }] -- The schedule region must be keyboard-scrollable. */
import { eachDayOfInterval, endOfMonth, format, startOfMonth } from 'date-fns';
import { id } from 'date-fns/locale/id';
import { formatInTimeZone } from 'date-fns-tz';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import type { RosterShift, ShiftTemplate } from './api';
import { findConsecutiveShifts, localDate } from './calendar';

type Props = {
  month: Date;
  shifts: RosterShift[];
  templates: ShiftTemplate[];
  timezone: string;
  onEdit?: (shift: RosterShift) => void;
};

export function ScheduleGrid({ month, shifts, templates, timezone, onEdit }: Props) {
  const { t } = useTranslation();
  const days = eachDayOfInterval({ start: startOfMonth(month), end: endOfMonth(month) });
  const monthKey = localDate(month).slice(0, 7);
  const monthShifts = shifts.filter((shift) => shift.shift_date.startsWith(monthKey));
  const warningIds = findConsecutiveShifts(shifts);
  const headings = templates.filter((template) =>
    template.is_active || monthShifts.some((shift) => shift.template_id === template.id),
  );
  const headingsById = new Set(headings.map((template) => template.id));
  const hasOtherShifts = monthShifts.some((shift) => !headingsById.has(shift.template_id));
  const grouped = new Map<string, RosterShift[]>();
  for (const shift of monthShifts) {
    const key = `${shift.shift_date}:${headingsById.has(shift.template_id) ? shift.template_id : ''}`;
    const entries = grouped.get(key);
    if (entries) entries.push(shift);
    else grouped.set(key, [shift]);
  }

  if (!headings.length && !hasOtherShifts) {
    return <p>{t('securitySchedule.noTemplates')}</p>;
  }

  return (
    <div
      role="region"
      aria-label={t('securitySchedule.grid')}
      tabIndex={0}
      className="focus-ring max-w-full overflow-x-auto rounded-[14px] border border-divider bg-surface"
    >
      <table className="w-full min-w-xl border-collapse text-left text-sm">
        <caption className="sr-only">{t('securitySchedule.grid')}</caption>
        <thead className="bg-surface-subtle">
          <tr className="divide-x divide-divider">
            <th scope="col" className="p-3">{t('securitySchedule.date')}</th>
            {headings.map((template) => (
              <th key={template.id} scope="col" className="min-w-32 p-3">
                <span>{template.name}</span>
                <span className="mt-1 block whitespace-nowrap text-xs font-medium text-text-muted">
                  {template.start_time.slice(0, 5)}–{template.end_time.slice(0, 5)}
                </span>
              </th>
            ))}
            {hasOtherShifts && <th scope="col" className="min-w-32 p-3">{t('securitySchedule.otherShifts')}</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-divider">
          {days.map((day) => (
            <tr key={localDate(day)} className="divide-x divide-divider align-top">
              <th scope="row" className="whitespace-nowrap p-3 font-medium">
                <time dateTime={localDate(day)}>{format(day, 'EEE, d MMM', { locale: id })}</time>
              </th>
              {[...headings.map((template) => template.id), ...(hasOtherShifts ? [''] : [])].map((templateId) => {
                const entries = grouped.get(`${localDate(day)}:${templateId}`) ?? [];
                return (
                  <td key={templateId} className="p-2">
                    {entries.length === 0 ? (
                      <span className="px-1 text-text-muted">{t('securitySchedule.unassigned')}</span>
                    ) : (
                      <ul className="space-y-2">
                        {entries.map((shift) => (
                          <li key={shift.shift_id} className="rounded-[10px] bg-surface-subtle p-2">
                            <p className="break-words font-semibold">{shift.full_name}</p>
                            <p className="break-words text-text-muted">
                              {shift.post_name || t('securitySchedule.noPost')}
                            </p>
                            <p className="text-xs text-text-muted">
                              {formatInTimeZone(shift.start_at, timezone, 'HH:mm')}–
                              {formatInTimeZone(shift.end_at, timezone, 'HH:mm')}
                              {' · '}{t(`securitySchedule.status.${shift.status}`)}
                            </p>
                            {warningIds.has(shift.shift_id) && (
                              <p className="mt-1 text-xs font-semibold text-warning-text">
                                {t('securitySchedule.consecutive')}
                              </p>
                            )}
                            {onEdit && shift.status === 'scheduled' && shift.post_id && shift.template_id && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="mt-1"
                                onClick={() => onEdit(shift)}
                                aria-label={t('securitySchedule.editOfficer', { name: shift.full_name })}
                              >
                                {t('common.edit')}
                              </Button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
