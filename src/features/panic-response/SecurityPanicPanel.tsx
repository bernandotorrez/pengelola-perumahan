import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { toAppError } from '@/lib/errors';
import { PanicHistoryList, PanicIncidentList } from './PanicIncidentList';
import { useOpenPanicIncidents, usePanicRealtime } from './usePanicResponse';
import { usePanicSound } from './usePanicSound';

export function SecurityPanicPanel() {
  const { t } = useTranslation();
  const [showHistory, setShowHistory] = useState(false);
  const incidents = useOpenPanicIncidents();
  const sound = usePanicSound(incidents.data);
  usePanicRealtime();

  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-bold">{t('panicResponder.open_incidents')}</h2>
      {incidents.isPending && <p role="status">{t('common.loading')}</p>}
      {incidents.error && <Alert variant="danger">{t(toAppError(incidents.error).messageKey)}</Alert>}
      {incidents.data?.length === 0 && <p>{t('panicResponder.no_open')}</p>}
      {Boolean(incidents.data?.length) && !incidents.error && (
        <PanicIncidentList incidents={incidents.data ?? []} area="security" />
      )}
      <Button variant="outline" className="min-h-14" aria-pressed={sound.enabled}
        onClick={() => void sound.toggle()}>
        {t('panicResponder.sound_toggle')}
      </Button>
      {sound.unavailable && <p role="status">{t('panicResponder.sound_unavailable')}</p>}
      <details onToggle={(event) => setShowHistory(event.currentTarget.open)}>
        <summary className="focus-ring min-h-14 cursor-pointer rounded-[10px] px-2 py-4 font-semibold">
          {t('panicResponder.history')}
        </summary>
        {showHistory && <PanicHistoryList area="security" />}
      </details>
    </Card>
  );
}
