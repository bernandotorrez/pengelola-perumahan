import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CalendarDays, Package, QrCode, UserPlus, Users, Wrench } from '@/components/icons';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/useAuth';
import { SecurityPanicPanel } from '@/features/panic-response/SecurityPanicPanel';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { hasRole } from '@/lib/permissions';
import { listAttendanceShifts, readAttendancePosition, recordAttendance, uploadAttendancePhoto } from './api';
import { getCheckInStatus } from './attendance';
import { ActionGrid, ActionTile } from './SecurityActions';

export function SecurityHomePage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const userId = session?.user.id ?? '';
  const [now, setNow] = useState(Date.now);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);
  const shifts = useQuery({
    queryKey: ['attendance-shifts', estateId, userId],
    queryFn: () => listAttendanceShifts(estateId, userId),
    enabled: Boolean(estateId && userId),
  });
  const shift = shifts.data?.find((item) => item.status === 'on_duty')
    ?? shifts.data?.find((item) => Date.parse(item.end_at) > now);
  const checkout = shift?.status === 'on_duty';
  const status = shift && !checkout ? getCheckInStatus(shift.start_at, now) : null;
  const canRecord = checkout || status === 'open' || status === 'late';

  return (
    <div className="space-y-4">
      <PageHeader title={t('security_attendance.home')} />
      {message && <p role="status">{message}</p>}
      <SecurityPanicPanel />
      {shifts.isPending && <p role="status">{t('securitySchedule.loading')}</p>}
      {shifts.error && <Alert variant="danger">{t(toAppError(shifts.error).messageKey)}</Alert>}
      {shifts.data && !shift && (
        <Card className="p-4 text-text-muted">
          <p>{t('security_attendance.no_shift')}</p>
        </Card>
      )}
      {shift && (
        <Card className="space-y-4">
          <div>
            <h2 className="text-lg font-bold">{shift.shift_templates?.name ?? t('security_attendance.shift')}</h2>
            <p>{shift.security_posts?.name ?? t('securitySchedule.noPost')}</p>
            <p className="text-sm text-text-muted">
              {formatDateTime(shift.start_at)} – {formatDateTime(shift.end_at)}
            </p>
          </div>
          {status && <p className="text-sm">{t(`security_attendance.check_in.${status}`)}</p>}
          {canRecord && (
            <AttendanceForm
              key={`${shift.id}:${checkout}`}
              action={checkout ? 'out' : 'in'}
              estateId={estateId}
              shiftId={shift.id}
              onSaved={() => {
                setMessage(t(checkout ? 'security_attendance.checked_out' : 'security_attendance.checked_in'));
                void shifts.refetch();
              }}
            />
          )}
        </Card>
      )}
      {hasRole(claims, 'security') && (
        <ActionTile to="/security/scan" icon={QrCode} primary>
          {t('visitor_gate.scan')}
        </ActionTile>
      )}
      <ActionGrid>
        {hasRole(claims, 'security') && (
          <>
            <ActionTile to="/security/tamu/baru" icon={UserPlus}>
              {t('visitor_walk_in.new')}
            </ActionTile>
            <ActionTile to="/security/tamu/baru" search={{ mode: 'kurir' }} icon={Package}>
              {t('visitor_walk_in.quick_title')}
            </ActionTile>
          </>
        )}
        <ActionTile to="/security/tamu" icon={Users}>
          {t('visitor_gate.inside')}
        </ActionTile>
        <ActionTile to="/security/jadwal" icon={CalendarDays}>
          {t('securitySchedule.title')}
        </ActionTile>
        <ActionTile to="/security/perawatan" icon={Wrench}>
          {t('nav.menu.report_problem')}
        </ActionTile>
      </ActionGrid>
    </div>
  );
}

function AttendanceForm({ action, estateId, shiftId, onSaved }: {
  action: 'in' | 'out'; estateId: string; shiftId: string; onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [file, setFile] = useState<File>();
  const [uploadedPath, setUploadedPath] = useState<string>();
  const save = useMutation({
    async mutationFn(photo: File) {
      const position = await readAttendancePosition();
      const path = uploadedPath ?? await uploadAttendancePhoto(estateId, shiftId, photo);
      setUploadedPath(path);
      await recordAttendance(action, shiftId, path, position);
    },
    onSuccess: onSaved,
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (file) save.mutate(file);
  }

  return (
    <form className="space-y-3" onSubmit={submit}>
      <FormField label={t('security_attendance.selfie')} hint={t('security_attendance.photo_format')} required>
        <Input
          type="file" accept="image/jpeg,image/png,image/webp" capture="user" required disabled={save.isPending}
          onChange={(event) => {
            setFile(event.target.files?.[0]);
            setUploadedPath(undefined);
            save.reset();
          }}
        />
      </FormField>
      {save.error && <Alert variant="danger">{t(toAppError(save.error).messageKey)}</Alert>}
      <Button type="submit" className="min-h-14 w-full" loading={save.isPending} disabled={!file}>
        {t(action === 'in' ? 'security_attendance.start_shift' : 'security_attendance.end_shift')}
      </Button>
    </form>
  );
}
