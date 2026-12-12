import { useQuery } from '@tanstack/react-query';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/useAuth';
import { getAssetAvailability } from './loan-api';

function dateOffset(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function AssetCalendar({ assetId, timezone }: { assetId: string; timezone: string }) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const headingId = useId();
  const [firstDay, setFirstDay] = useState(() => formatInTimeZone(new Date(), timezone, 'yyyy-MM-dd'));
  const from = fromZonedTime(firstDay, timezone).toISOString();
  const to = fromZonedTime(dateOffset(firstDay, 7), timezone).toISOString();
  const availability = useQuery({
    queryKey: ['assets', claims?.estate_id, 'availability', assetId, from, to, session?.user.id],
    queryFn: () => getAssetAvailability(assetId, from, to),
  });
  const dateLabel = new Intl.DateTimeFormat('id-ID', { timeZone: timezone, weekday: 'short', month: 'short', day: 'numeric' });
  const timeLabel = new Intl.DateTimeFormat('id-ID', { timeZone: timezone, hour: '2-digit', minute: '2-digit' });

  return (
    <section aria-labelledby={headingId} className="max-w-3xl">
      <Card className="space-y-4">
        <div className="space-y-1">
          <CardTitle id={headingId}>{t('assets.availability')}</CardTitle>
          <p className="text-sm text-text-muted">{t('assets.availability_hint', { timezone })}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <FormField label={t('assets.week_from')}>
            <Input type="date" value={firstDay} max="9999-12-24" min="1900-01-01" onChange={(event) => {
              if (event.target.validity.valid && event.target.value) setFirstDay(event.target.value);
            }} />
          </FormField>
          <Button variant="outline" disabled={firstDay <= '1900-01-07'} onClick={() => setFirstDay(dateOffset(firstDay, -7))}>
            {t('assets.previous_week')}
          </Button>
          <Button variant="outline" disabled={firstDay >= '9999-12-18'} onClick={() => setFirstDay(dateOffset(firstDay, 7))}>
            {t('assets.next_week')}
          </Button>
        </div>
        {availability.isPending && <p role="status">{t('common.loading')}</p>}
        {availability.isError && (
          <Alert variant="danger" title={t('assets.availability_error')} action={
            <Button variant="outline" onClick={() => void availability.refetch()}>{t('common.retry')}</Button>
          } />
        )}
        {availability.isSuccess && (
          <ul className="divide-y divide-divider">
            {Array.from({ length: 7 }, (_, offset) => {
              const day = dateOffset(firstDay, offset);
              const start = fromZonedTime(day, timezone);
              const end = fromZonedTime(dateOffset(day, 1), timezone);
              const reservations = availability.data.filter(({ start_at, end_at }) =>
                new Date(start_at) < end && new Date(end_at) > start
              );
              return (
                <li key={day} className="grid grid-cols-1 gap-y-1 py-2.5 min-[400px]:grid-cols-[9rem_1fr] min-[400px]:gap-x-3">
                  <h3 className="font-semibold"><time dateTime={day}>{dateLabel.format(start)}</time></h3>
                  {reservations.length ? (
                    <ul className="space-y-1">
                      {reservations.map(({ start_at, end_at, quantity_used }, index) => (
                        <li key={`${start_at}-${end_at}-${index}`} className="text-sm text-text">
                          {t('assets.reservation', {
                            count: quantity_used,
                            from: new Date(start_at) < start ? '00.00' : timeLabel.format(new Date(start_at)),
                            until: new Date(end_at) >= end ? '24.00' : timeLabel.format(new Date(end_at)),
                          })}
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-sm text-text-muted">{t('assets.no_reservation')}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </section>
  );
}
