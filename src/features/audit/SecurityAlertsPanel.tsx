import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Chip } from '@heroui/react';
import { ShieldAlert, ShieldCheck } from '@/components/icons';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { listSecurityAlerts, type SecurityAlert } from './api';

const WINDOWS = [1, 7, 30] as const;

function windowLabel(t: TFunction, days: number): string {
  return days === 1
    ? t('audit.alerts.window_today')
    : t('audit.alerts.window_days', { count: days });
}

const SEVERITY_TONE: Record<SecurityAlert['severity'], string> = {
  high: 'bg-danger-soft text-danger-text',
  medium: 'bg-warning-soft text-warning-text',
  low: 'bg-info-soft text-info-text',
};

export function SecurityAlertsPanel() {
  const { t } = useTranslation();
  const [days, setDays] = useState<number>(7);
  const alertsQuery = useQuery({
    queryKey: ['audit', 'alerts', days],
    queryFn: () => listSecurityAlerts(days),
  });
  const alerts = alertsQuery.data ?? [];

  return (
    <DataPanel
      title={t('audit.alerts.title')}
      description={t('audit.alerts.description')}
      count={alertsQuery.isSuccess ? alerts.length : undefined}
      flush
      actions={
        <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
          <SelectTrigger aria-label={t('audit.alerts.window_label')} className="min-w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {WINDOWS.map((w) => (
              <SelectItem key={w} value={String(w)}>
                {windowLabel(t, w)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    >
      {alertsQuery.isLoading ? (
        <Skeleton className="m-4 h-24" />
      ) : alertsQuery.isError ? (
        <div className="p-4">
          <Alert
            variant="danger"
            title={t('audit.alerts.load_failed')}
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void alertsQuery.refetch()}
              >
                {t('common.retry')}
              </Button>
            }
          >
            {t('errors.unknown')}
          </Alert>
        </div>
      ) : alerts.length === 0 ? (
        <div className="flex items-center gap-3 p-4 text-sm text-text-muted">
          <ShieldCheck className="size-5 shrink-0 text-success-text" aria-hidden="true" />
          <p>
            {days === 1
              ? t('audit.alerts.none_today')
              : t('audit.alerts.none_days', { count: days })}
          </p>
        </div>
      ) : (
        <div {...scrollRegionProps('Tabel peringatan keamanan')}>
          <table className="sp-table sp-table--stack">
            <thead>
              <tr>
                <th scope="col">{t('audit.alerts.columns.severity')}</th>
                <th scope="col">{t('audit.alerts.columns.kind')}</th>
                <th scope="col">{t('audit.alerts.columns.actor')}</th>
                <th scope="col">{t('audit.alerts.columns.date')}</th>
                <th scope="col">{t('audit.alerts.columns.count')}</th>
              </tr>
            </thead>
            <tbody>
              {alerts.map((alert) => (
                <tr key={alert.alert_key}>
                  <td data-label={t('audit.alerts.columns.severity')}>
                    <Chip
                      variant="soft"
                      size="md"
                      className={cn(
                        'min-h-[26px] gap-1.5 rounded-full px-2.5 text-xs font-semibold',
                        SEVERITY_TONE[alert.severity],
                      )}
                    >
                      <ShieldAlert className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{t(`audit.alerts.severity.${alert.severity}`)}</span>
                    </Chip>
                  </td>
                  <td data-label={t('audit.alerts.columns.kind')}>
                    <p className="font-semibold text-text">
                      {t(`audit.alerts.kind.${alert.kind}.title`)}
                    </p>
                    <p className="text-sm text-text-muted">
                      {t(`audit.alerts.kind.${alert.kind}.hint`)}
                    </p>
                  </td>
                  <td data-label={t('audit.alerts.columns.actor')}>
                    {alert.actor_name ?? t('audit.unknown_actor')}
                  </td>
                  <td data-label={t('audit.alerts.columns.date')} className="num">
                    {formatDate(alert.alert_date)}
                  </td>
                  <td data-label={t('audit.alerts.columns.count')} className="num font-semibold">
                    {alert.event_count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DataPanel>
  );
}
