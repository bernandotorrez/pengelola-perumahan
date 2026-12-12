import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { endOfMonth, parseISO } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/useAuth';
import { readSecurityRoster, type RosterShift } from '@/features/security-shifts/api';
import { localDate } from '@/features/security-shifts/calendar';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { hasRole } from '@/lib/permissions';
import { requestSwap } from './api';
import { ShiftSwapRequests } from './ShiftSwapRequests';

export function SecurityRosterPage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const userId = session?.user.id ?? '';
  const estateId = claims?.estate_id ?? '';
  const [now] = useState(Date.now);
  const [month, setMonth] = useState(() => formatInTimeZone(now, 'Asia/Jakarta', 'yyyy-MM'));
  const from = `${month}-01`;
  const to = localDate(endOfMonth(parseISO(from)));
  const roster = useQuery({
    queryKey: ['security-roster', estateId, from, to],
    queryFn: () => readSecurityRoster(from, to),
    enabled: Boolean(estateId && month),
  });

  return (
    <div className="space-y-4">
      <PageHeader title={t('securitySchedule.title')} backTo="/security" />
      <FormField label={t('security_attendance.month')}>
        <Input type="month" value={month} onChange={(event) => event.target.value && setMonth(event.target.value)} />
      </FormField>
      {roster.isPending && <p role="status">{t('securitySchedule.loading')}</p>}
      {roster.error && <Alert variant="danger">{t(toAppError(roster.error).messageKey)}</Alert>}
      {roster.data?.length === 0 && <p>{t('security_attendance.no_roster')}</p>}
      {roster.data && hasRole(claims, 'security') && (
        <SwapForm
          key={from}
          own={roster.data.filter((shift) => shift.user_id === userId && shift.status === 'scheduled' && Date.parse(shift.start_at) > now)}
          peers={roster.data.filter((shift) => shift.user_id !== userId && shift.status === 'scheduled' && Date.parse(shift.start_at) > now)}
        />
      )}
      <ShiftSwapRequests />
      {Boolean(roster.data?.length) && (
        <ul className="divide-y divide-divider">
          {roster.data?.map((shift) => (
            <li key={shift.shift_id} className="space-y-1 py-3">
              <p className="font-semibold">{shift.full_name} · {shift.template_name}</p>
              <p className="text-sm">{formatDateTime(shift.start_at)} – {formatDateTime(shift.end_at)}</p>
              <p className="text-sm text-text-muted">
                {shift.post_name ?? t('securitySchedule.noPost')} · {t(`securitySchedule.status.${shift.status}`)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const selectClassName = 'focus-ring min-h-14 w-full rounded-[10px] border border-border-control bg-surface px-3';

function SwapForm({ own, peers }: { own: RosterShift[]; peers: RosterShift[] }) {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const [target, setTarget] = useState('');
  const queryClient = useQueryClient();
  const officers = new Map(peers.map((shift) => [shift.user_id, shift.full_name]));
  const send = useMutation({
    mutationFn: requestSwap,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['security-swaps', claims?.estate_id] });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    send.mutate({
      p_shift_id: String(form.get('own')),
      p_target_user_id: target,
      p_target_shift_id: String(form.get('peer-shift') ?? '') || undefined,
      p_reason: String(form.get('reason') ?? '') || undefined,
    });
  }

  if (!own.length || !officers.size) return null;
  return (
    <Card>
      <form onSubmit={submit} className="space-y-3">
        <h2 className="font-bold">{t('security_attendance.request_swap')}</h2>
        <FormField label={t('security_attendance.my_shift')} required>
          <select name="own" className={selectClassName} required>
            {own.map((shift) => <option key={shift.shift_id} value={shift.shift_id}>{formatDateTime(shift.start_at)} · {shift.template_name}</option>)}
          </select>
        </FormField>
        <FormField label={t('security_attendance.peer')} required>
          <select className={selectClassName} value={target} onChange={(event) => setTarget(event.target.value)} required>
            <option value="" disabled>{t('securitySchedule.chooseOfficer')}</option>
            {[...officers].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </FormField>
        {target && (
          <FormField label={t('security_attendance.peer_shift')}>
            <select key={target} name="peer-shift" className={selectClassName}>
              <option value="">{t('security_attendance.transfer')}</option>
              {peers.filter((shift) => shift.user_id === target).map((shift) => (
                <option key={shift.shift_id} value={shift.shift_id}>{formatDateTime(shift.start_at)} · {shift.template_name}</option>
              ))}
            </select>
          </FormField>
        )}
        <FormField label={t('security_attendance.reason')}>
          <Input name="reason" maxLength={500} />
        </FormField>
        {send.error && <Alert variant="danger">{t(toAppError(send.error).messageKey)}</Alert>}
        {send.isSuccess && <p role="status">{t('security_attendance.swap_sent')}</p>}
        <Button type="submit" className="min-h-14" loading={send.isPending} disabled={!target}>
          {t('security_attendance.send_swap')}
        </Button>
      </form>
    </Card>
  );
}
