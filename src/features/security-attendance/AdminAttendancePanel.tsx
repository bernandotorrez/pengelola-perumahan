import { logDataExport } from '@/lib/dataExportLog';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { hasAnyRole, hasRole } from '@/lib/permissions';
import { readAttendanceSummary } from './api';
import { ShiftSwapRequests } from './ShiftSwapRequests';

export function AdminAttendancePanel({ month }: { month: string }) {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const canReview = hasAnyRole(claims, ['koordinator_security', 'ketua_rw', 'super_admin']);
  const summary = useQuery({
    queryKey: ['attendance-summary', estateId, month],
    queryFn: () => readAttendanceSummary(month),
    enabled: Boolean(estateId && canReview),
  });

  async function exportExcel() {
    if (!summary.data?.length) return;
    const { utils, writeFile } = await import('xlsx');
    const workbook = utils.book_new();
    const rows = summary.data.map((record) => ({
      [t('securitySchedule.officer')]: record.full_name,
      [t('security_attendance.scheduled')]: record.shift_count,
      [t('securitySchedule.status.completed')]: record.completed_count,
      [t('securitySchedule.status.absent')]: record.absent_count,
      [t('security_attendance.late')]: record.late_count,
    }));
    utils.book_append_sheet(workbook, utils.json_to_sheet(rows), t('security_attendance.summary'));
    writeFile(workbook, `absensi-security-${month}.xlsx`);
    void logDataExport('attendance_excel', rows.length);
  }

  if (!canReview) return null;
  return (
    <>
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold">{t('security_attendance.summary')}</h2>
          <Button variant="outline" disabled={!summary.data?.length} onClick={() => void exportExcel()}>
            {t('security_attendance.export')}
          </Button>
        </div>
        {summary.isPending && <p role="status">{t('securitySchedule.loading')}</p>}
        {summary.error && <Alert variant="danger">{t(toAppError(summary.error).messageKey)}</Alert>}
        {summary.data?.length === 0 && <p>{t('security_attendance.no_roster')}</p>}
        {summary.data?.map((record) => (
          <div key={record.user_id} className="border-t border-divider py-2">
            <p className="font-semibold">{record.full_name}</p>
            <p className="text-sm text-text-muted">{t('security_attendance.summary_row', {
              total: record.shift_count, completed: record.completed_count, absent: record.absent_count, late: record.late_count,
            })}</p>
          </div>
        ))}
      </Card>
      {hasRole(claims, 'koordinator_security') && <ShiftSwapRequests coordinator />}
    </>
  );
}
