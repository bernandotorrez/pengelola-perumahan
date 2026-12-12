import { useQuery, useQueryClient } from '@tanstack/react-query';
import { addMonths, parseISO } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays, CircleAlert, Users } from '@/components/icons';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/useAuth';
import { AdminAttendancePanel } from '@/features/security-attendance/AdminAttendancePanel';
import { toAppError } from '@/lib/errors';
import { formatPeriod } from '@/lib/format';
import { hasRole } from '@/lib/permissions';
import { readScheduleOptions, readSecurityRoster, type RosterShift } from './api';
import { findConsecutiveShifts, getRosterRange, localDate } from './calendar';
import { AssignShiftDialog, CopyScheduleDialog } from './ScheduleDialogs';
import { ScheduleGrid } from './ScheduleGrid';
import { ScheduleSettings } from './ScheduleSettings';

type Editor = { kind: 'assign'; shift?: RosterShift } | { kind: 'copy' };

export function SecuritySchedulePage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const canSchedule = hasRole(claims, 'koordinator_security');
  const canConfigure = canSchedule || hasRole(claims, 'super_admin');
  const [month, setMonth] = useState(() => parseISO(formatInTimeZone(new Date(), 'Asia/Jakarta', 'yyyy-MM-01')));
  const [editor, setEditor] = useState<Editor>();
  const [copyResult, setCopyResult] = useState<string>();
  const dialogTrigger = useRef<HTMLElement | null>(null);
  const queryClient = useQueryClient();
  const range = getRosterRange(month);
  const from = localDate(range.from);
  const to = localDate(range.to);
  const monthStart = localDate(month);
  const options = useQuery({
    queryKey: ['security-schedule-options', estateId, canSchedule],
    queryFn: () => readScheduleOptions(estateId, canSchedule),
    enabled: Boolean(estateId),
  });
  const roster = useQuery({
    queryKey: ['security-roster', estateId, from, to],
    queryFn: () => readSecurityRoster(from, to),
    enabled: Boolean(estateId),
  });
  const error = options.error ?? roster.error;
  const monthShifts = roster.data?.filter((shift) => shift.shift_date.startsWith(monthStart.slice(0, 7))) ?? [];
  const warningIds = findConsecutiveShifts(roster.data ?? []);

  function refreshRoster() {
    void queryClient.invalidateQueries({ queryKey: ['security-roster', estateId] });
  }

  function finish(date: string) {
    setMonth(parseISO(date.slice(0, 7) + '-01'));
    setEditor(undefined);
    refreshRoster();
  }

  function openEditor(next: Editor) {
    dialogTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEditor(next);
  }

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title={t('securitySchedule.title')}
        actions={canSchedule && options.data && (
          <>
            <Button
              onClick={() => openEditor({ kind: 'assign' })}
              disabled={!options.data.staff.length || !options.data.posts.some((post) => post.is_active)
                || !options.data.templates.some((template) => template.is_active)}
            >
              {t('securitySchedule.addShift')}
            </Button>
            <Button variant="outline" onClick={() => openEditor({ kind: 'copy' })}>
              {t('securitySchedule.copy')}
            </Button>
          </>
        )}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => setMonth((value) => addMonths(value, -1))}>
          {t('securitySchedule.previousMonth')}
        </Button>
        <h2 className="px-2 font-bold" aria-live="polite">{formatPeriod(monthStart)}</h2>
        <Button variant="outline" onClick={() => setMonth((value) => addMonths(value, 1))}>
          {t('securitySchedule.nextMonth')}
        </Button>
      </div>
      {error && <Alert variant="danger">{t(toAppError(error).messageKey)}</Alert>}
      {(options.isPending || roster.isPending) && <p role="status">{t('securitySchedule.loading')}</p>}
      {copyResult && <Alert variant="info">{copyResult}</Alert>}
      {roster.data && (
        <StatGrid className="xl:grid-cols-3">
          <StatCard label={t('securitySchedule.statShifts')} value={monthShifts.length} icon={CalendarDays} />
          <StatCard
            label={t('securitySchedule.statOfficers')}
            value={new Set(monthShifts.map((shift) => shift.user_id)).size}
            icon={Users}
            tone="info"
          />
          <StatCard
            label={t('securitySchedule.statConsecutive')}
            value={monthShifts.filter((shift) => warningIds.has(shift.shift_id)).length}
            icon={CircleAlert}
            tone="warning"
          />
        </StatGrid>
      )}
      {options.data && roster.data && (
        <ScheduleGrid
          month={month}
          shifts={roster.data}
          templates={options.data.templates}
          timezone={options.data.timezone}
          onEdit={canSchedule ? (shift) => openEditor({ kind: 'assign', shift }) : undefined}
        />
      )}
      {canConfigure && options.data && (
        <ScheduleSettings
          estateId={estateId}
          posts={options.data.posts}
          templates={options.data.templates}
          onSaved={() => void options.refetch()}
        />
      )}
      <AdminAttendancePanel month={monthStart.slice(0, 7)} />
      {editor?.kind === 'assign' && options.data && (
        <AssignShiftDialog
          shift={editor.shift}
          initialDate={monthStart}
          staff={options.data.staff}
          posts={options.data.posts.filter((post) => post.is_active || post.id === editor.shift?.post_id)}
          templates={options.data.templates.filter((template) => template.is_active || template.id === editor.shift?.template_id)}
          onSaved={finish}
          onClose={() => setEditor(undefined)}
          onClosed={() => dialogTrigger.current?.focus()}
        />
      )}
      {editor?.kind === 'copy' && (
        <CopyScheduleDialog
          monthStart={monthStart}
          onCopied={(result, date) => {
            setCopyResult(t('securitySchedule.copyResult', {
              copied: result.copied_count,
              conflicts: result.conflict_count,
              skipped: result.skipped_count,
            }));
            finish(date);
          }}
          onClose={() => setEditor(undefined)}
          onClosed={() => dialogTrigger.current?.focus()}
        />
      )}
    </div>
  );
}
