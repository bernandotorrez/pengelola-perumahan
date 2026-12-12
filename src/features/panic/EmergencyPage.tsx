import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/useAuth';
import { SecurityPostContact } from '@/features/home/SecurityPostContact';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { getMyEmergencyEvents, searchEmergencyUnits, sendEmergency } from './api';
import { EmergencyHoldButton } from './EmergencyHoldButton';
import { useOnline } from './useOnline';

type Coordinates = Pick<GeolocationCoordinates, 'latitude' | 'longitude' | 'accuracy'>;
type SelectedUnit = { id: string; label: string };

export function EmergencyPage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const navigate = useNavigate();
  const online = useOnline();
  const estateId = claims?.estate_id ?? '';
  const userId = session?.user.id ?? '';
  const ownUnit = claims?.occupied_unit_ids[0];
  const [unit, setUnit] = useState<SelectedUnit>();
  const [query, setQuery] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [location, setLocation] = useState<Coordinates>();
  const [locating, setLocating] = useState(false);
  const [locationFailed, setLocationFailed] = useState(false);
  const requestId = useRef<string | undefined>(undefined);
  const sending = useRef(false);

  const search = query.trim();
  const unitId = ownUnit ?? unit?.id;
  const units = useQuery({
    queryKey: ['emergency-unit-search', estateId, userId, search],
    enabled: Boolean(!ownUnit && !unit && online && search.length >= 2),
    queryFn: () => searchEmergencyUnits(search),
    retry: false,
  });
  const history = useQuery({
    queryKey: ['emergency-history', estateId, userId],
    enabled: Boolean(estateId && userId),
    queryFn: () => getMyEmergencyEvents(estateId, userId),
    refetchOnMount: 'always',
  });
  const send = useMutation({
    mutationFn: () => sendEmergency(requestId.current ??= crypto.randomUUID(), unitId, location),
    networkMode: 'always',
    onSuccess: async ({ id }) => {
      setConfirming(false);
      if (typeof navigator.vibrate === 'function') navigator.vibrate(40);
      await navigate({ to: '/darurat/$id', params: { id } });
    },
    onSettled: () => { sending.current = false; },
  });
  const disabled = !(online && unitId) || send.isPending;
  const error = send.isError ? toAppError(send.error) : undefined;

  function activate() {
    if (!navigator.onLine || disabled || sending.current) return;
    sending.current = true;
    send.mutate();
  }

  function readLocation() {
    if (!navigator.geolocation) {
      setLocationFailed(true);
      return;
    }
    setLocating(true);
    setLocationFailed(false);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocation(coords);
        setLocating(false);
      },
      () => {
        setLocating(false);
        setLocationFailed(true);
      },
      { timeout: 5_000, maximumAge: 0 },
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader title={t('nav.panic')} backTo="/" />
      {!online && <Alert variant="danger">{t('residentEmergency.offline')}</Alert>}
      <Card>
        <CardContent className="space-y-4 pt-6">
          {error && !confirming && (
            <Alert variant="danger">{t(error.messageKey, { defaultValue: t('errors.unknown') })}</Alert>
          )}
          {!ownUnit && online && (
            <div className="space-y-2">
              <label className="block font-semibold" htmlFor="emergency-unit">{t('residentEmergency.pickUnit')}</label>
              <Input
                id="emergency-unit"
                maxLength={20}
                value={unit?.label ?? query}
                placeholder={t('residentEmergency.unitPlaceholder')}
                onChange={(event) => {
                  setUnit(undefined);
                  setQuery(event.currentTarget.value);
                }}
              />
              {units.isFetching && <p role="status">{t('common.loading')}</p>}
              {units.isError && <Alert variant="danger">{t('residentEmergency.unitSearchError')}</Alert>}
              {!unit && search.length >= 2 && units.isSuccess && (
                units.data.length ? (
                  <ul className="space-y-2">
                    {units.data.map((option) => (
                      <li key={option.unit_id}>
                        <Button variant="outline" className="w-full justify-start" onClick={() => setUnit({ id: option.unit_id, label: option.label })}>
                          {t('home.address', { unit: option.label, rt: String(option.rt_number).padStart(2, '0') })}
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : <p>{t('residentEmergency.noMatchingUnit')}</p>
              )}
            </div>
          )}
          <div className="flex flex-col items-center gap-4 text-center">
            <p className="font-semibold">{t('residentEmergency.holdInstruction')}</p>
            <EmergencyHoldButton disabled={disabled} onHold={activate} onTap={() => setConfirming(true)} />
            <Dialog open={confirming} onOpenChange={(open) => { if (!send.isPending) setConfirming(open); }}>
              <DialogTrigger asChild>
                <Button variant="outline" disabled={disabled}>{t('residentEmergency.confirmAlternative')}</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t('residentEmergency.confirmTitle')}</DialogTitle>
                  <DialogDescription>{t('residentEmergency.confirmDescription')}</DialogDescription>
                </DialogHeader>
                {!online && <Alert variant="danger">{t('residentEmergency.offline')}</Alert>}
                {error && (
                  <Alert variant="danger">{t(error.messageKey, { defaultValue: t('errors.unknown') })}</Alert>
                )}
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="outline" disabled={send.isPending}>{t('common.cancel')}</Button>
                  </DialogClose>
                  <Button variant="destructive" loading={send.isPending} disabled={!online} onClick={activate}>
                    {t('residentEmergency.send')}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            {send.isPending && <p role="status">{t('residentEmergency.sending')}</p>}
            {online && !location && (
              <Button variant="ghost" loading={locating} onClick={readLocation}>{t('residentEmergency.includeLocation')}</Button>
            )}
            {location && <p role="status">{t('residentEmergency.locationReady')}</p>}
            {locationFailed && <p role="status">{t('residentEmergency.locationUnavailable')}</p>}
          </div>
          <div className="space-y-2 border-t border-divider pt-4">
            <p className="text-sm text-text-muted">{t('residentEmergency.callFallback')}</p>
            <SecurityPostContact />
          </div>
        </CardContent>
      </Card>

      {history.data?.length ? (
        <Card>
          <CardHeader><CardTitle>{t('residentEmergency.history')}</CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y divide-divider">
              {history.data.map((event) => (
                <li key={event.id}>
                  <Link
                    to="/darurat/$id"
                    params={{ id: event.id }}
                    className="focus-ring flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-3"
                  >
                    <span>
                      <span className="block font-semibold">{t(`residentEmergency.types.${event.type}`)}</span>
                      <span className="text-sm text-text-muted">{formatDateTime(event.triggered_at)}</span>
                    </span>
                    <StatusBadge domain="panic" value={event.status} />
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
