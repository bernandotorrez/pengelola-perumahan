import { useMutation, useQuery } from '@tanstack/react-query';
import { Flame, HeartPulse, ShieldAlert, TriangleAlert } from '@/components/icons';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/useAuth';
import { SecurityPostContact } from '@/features/home/SecurityPostContact';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { getEmergencyStatus, updateEmergency, type PanicType } from './api';
import { EmergencyGpsMap } from './EmergencyGpsMap';
import { useOnline } from './useOnline';

const categories = [
  { value: 'fire', Icon: Flame },
  { value: 'crime', Icon: ShieldAlert },
  { value: 'medical', Icon: HeartPulse },
  { value: 'other', Icon: TriangleAlert },
] satisfies { value: PanicType; Icon: typeof Flame }[];

export function EmergencyStatusPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const userId = session?.user.id ?? '';
  const channelId = useId();
  const online = useOnline();
  const [showTypes, setShowTypes] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [helping, setHelping] = useState(false);
  const [now, setNow] = useState(Date.now);
  const cancelButton = useRef<HTMLButtonElement>(null);

  const detail = useQuery({
    queryKey: ['emergency', estateId, userId, id],
    enabled: Boolean(estateId && userId),
    queryFn: () => getEmergencyStatus(id),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === 'active' || status === 'acknowledged' ? 5_000 : false;
    },
    refetchIntervalInBackground: true,
    retry: false,
  });
  const { refetch } = detail;

  useEffect(() => {
    if (!estateId || !userId) return;
    const channel = supabase
      .channel(`resident-panic:${estateId}:${id}:${channelId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'panic_events',
          filter: `estate_id=eq.${estateId}`,
        },
        (change) => {
          if (change.new.id === id) void refetch();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [channelId, estateId, id, refetch, userId]);

  const event = detail.data;
  const active = event?.status === 'active';
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [active]);

  const change = useMutation({
    mutationFn: (action: Parameters<typeof updateEmergency>[1]) => updateEmergency(id, action),
    networkMode: 'always',
    onSuccess: async (_result, action) => {
      if (action.type === 'cancel') {
        setCancelling(false);
        setReason('');
      }
      if (action.type === 'category') setShowTypes(false);
      if (action.type === 'help') setHelping(true);
      await refetch();
    },
    onError: (error, action) => {
      const key = toAppError(error).messageKey;
      if (action.type === 'cancel' && !action.reason && key === 'panicBackend.reason_required') {
        setCancelling(true);
      }
    },
  });

  const disabled = !online || change.isPending;
  const error = change.isError ? toAppError(change.error) : undefined;
  const triggered = event ? Date.parse(event.triggered_at) : 0;
  const cancelDeadline = event ? Date.parse(event.cancel_window_ends_at) : 0;
  const categorySeconds = Math.max(0, Math.ceil((triggered + 5_000 - now) / 1_000));
  const cancelSeconds = Math.max(0, Math.ceil((cancelDeadline - now) / 1_000));
  const chooseInitially =
    active && event?.can_set_type && event.type === 'general' && categorySeconds > 0;
  const statusMessage =
    event &&
    (event.status === 'acknowledged' && event.acknowledged_by_name
      ? t('residentEmergency.onTheWay', { name: event.acknowledged_by_name })
      : t(`residentEmergency.status.${event.status}`));

  function beginCancellation() {
    if (Date.now() <= cancelDeadline) change.mutate({ type: 'cancel' });
    else {
      change.reset();
      setCancelling(true);
    }
  }

  function submitCancellation(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    if (!disabled && reason.trim()) change.mutate({ type: 'cancel', reason: reason.trim() });
  }

  return (
    <div className="space-y-4">
      <PageHeader title={t('residentEmergency.statusTitle')} backTo="/darurat" />
      <p aria-live="assertive" aria-atomic="true" className="sr-only">
        {statusMessage}
      </p>
      {!online && <Alert variant="warning">{t('residentEmergency.offlineStatus')}</Alert>}
      {detail.isLoading && <p role="status">{t('common.loading')}</p>}
      {detail.isError && !event && (
        <Alert variant="danger">{t('residentEmergency.loadError')}</Alert>
      )}

      {event && (
        <Card>
          <CardHeader>
            <CardTitle>
              {event.unit_label} · RT {String(event.rt_number).padStart(2, '0')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div
              className={`space-y-2 rounded-xl p-4 ${active ? 'bg-danger-soft' : 'bg-surface-subtle'}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge domain="panic" value={event.status} />
                <span className="font-semibold">{t(`residentEmergency.types.${event.type}`)}</span>
              </div>
              <p aria-hidden="true" className="text-lg font-semibold leading-snug">
                {statusMessage}
              </p>
              <p className="text-sm text-text-muted">{formatDateTime(event.triggered_at)}</p>
            </div>
            {event.cancel_reason && (
              <p>{t('residentEmergency.cancelReasonValue', { reason: event.cancel_reason })}</p>
            )}
            {event.resolution_note && (
              <p>{t('residentEmergency.resolutionNote', { note: event.resolution_note })}</p>
            )}
            {active && event.escalated_at && (
              <Alert variant="warning">{t('residentEmergency.escalated')}</Alert>
            )}

            {event.can_set_type &&
              (chooseInitially || showTypes ? (
                <fieldset className="space-y-3">
                  <legend className="text-base font-semibold">
                    {t('residentEmergency.pickType')}
                  </legend>
                  {chooseInitially && (
                    <p className="text-sm text-text-muted">
                      {t('residentEmergency.typeSeconds', { count: categorySeconds })}
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    {categories.map(({ value, Icon }) => (
                      <Button
                        key={value}
                        variant={event.type === value ? 'secondary' : 'outline'}
                        className="h-auto min-h-24 w-full flex-col gap-2 px-3 py-4 text-center whitespace-normal break-words"
                        disabled={disabled}
                        onClick={() => change.mutate({ type: 'category', category: value })}
                      >
                        <Icon className="size-6 shrink-0" aria-hidden="true" />
                        {t(`residentEmergency.types.${value}`)}
                      </Button>
                    ))}
                  </div>
                </fieldset>
              ) : (
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={disabled}
                  onClick={() => setShowTypes(true)}
                >
                  {t('residentEmergency.changeType')}
                </Button>
              ))}
            <EmergencyGpsMap lat={event.lat} lng={event.lng} />
            {event.can_cancel && (
              <div className="space-y-2 border-t border-divider pt-4">
                {!event.neighbors_notified_at && cancelSeconds > 0 && (
                  <p className="text-sm text-text-muted">
                    {t('residentEmergency.neighborSeconds', { count: cancelSeconds })}
                  </p>
                )}
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={disabled}
                  onClick={(event) => {
                    cancelButton.current = event.currentTarget;
                    beginCancellation();
                  }}
                >
                  {t(
                    cancelSeconds > 0
                      ? 'residentEmergency.cancelQuick'
                      : 'residentEmergency.cancelSignal',
                  )}
                </Button>
              </div>
            )}
            {event.can_help && !helping && (
              <Button
                variant="outline"
                className="w-full"
                disabled={disabled}
                onClick={() => change.mutate({ type: 'help' })}
              >
                {t('residentEmergency.help')}
              </Button>
            )}
            {helping && <p role="status">{t('residentEmergency.helpRecorded')}</p>}
            {error && !cancelling && (
              <Alert variant="danger">
                {t(error.messageKey, { defaultValue: t('errors.unknown') })}
              </Alert>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="space-y-2 pt-6">
          <p className="text-sm text-text-muted">{t('residentEmergency.callFallback')}</p>
          <SecurityPostContact phone={event?.security_phone} />
        </CardContent>
      </Card>

      <Dialog
        open={cancelling}
        onOpenChange={(open) => {
          if (!change.isPending) setCancelling(open);
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            cancelButton.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('residentEmergency.cancelSignal')}</DialogTitle>
            <DialogDescription>{t('residentEmergency.cancelDescription')}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitCancellation} className="space-y-2">
            <label htmlFor="emergency-cancel-reason" className="block font-semibold">
              {t('residentEmergency.cancelReason')}
            </label>
            <Textarea
              id="emergency-cancel-reason"
              value={reason}
              onChange={(event) => setReason(event.currentTarget.value)}
              maxLength={300}
              required
            />
            {error && (
              <Alert variant="danger">
                {t(error.messageKey, { defaultValue: t('errors.unknown') })}
              </Alert>
            )}
            {!online && <Alert variant="warning">{t('residentEmergency.offlineStatus')}</Alert>}
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline" disabled={change.isPending}>
                  {t('common.back')}
                </Button>
              </DialogClose>
              <Button
                type="submit"
                variant="destructive"
                loading={change.isPending}
                disabled={disabled || !reason.trim()}
              >
                {t('residentEmergency.cancelSignal')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
