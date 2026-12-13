import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { HeartPulse, ShieldAlert, ShieldCheck, Users } from '@/components/icons';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { canAccessPath, type PageDeny } from '@/components/layout/navigation';
import { Button } from '@/components/ui/button';
import type { AuditEntry, SecurityAlert } from '@/features/audit/api';
import { useAuth } from '@/features/auth/useAuth';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { relativeTime, type DashboardAccess } from './adminDashboardModel';
import {
  ALERT_SHOW,
  ALERT_WINDOW_DAYS,
  getAccountSummary,
  getJobHealth,
  getRecentActivity,
  getRecentSecurityAlerts,
  type JobHealthItem,
} from './adminSystemApi';

const STALE_MS = 60_000;

const SEVERITY_TONE: Record<SecurityAlert['severity'], string> = {
  high: 'bg-danger-soft text-danger-text',
  medium: 'bg-warning-soft text-warning-text',
  low: 'bg-info-soft text-info-text',
};

const JOB_TONE: Record<JobHealthItem['status'], string> = {
  failed: 'bg-danger-soft text-danger-text',
  running: 'bg-info-soft text-info-text',
  success: 'bg-success-soft text-success-text',
};

function humanizeJob(name: string): string {
  const text = name.replaceAll('_', ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

interface PanelState {
  isPending: boolean;
  isError: boolean;
  refetch: () => unknown;
}

/** Loading, error and empty states shared by the three list panels. */
function PanelBody<T>({
  state,
  items,
  empty,
  errorText,
  children,
}: {
  state: PanelState;
  items: readonly T[] | undefined;
  empty: string;
  errorText: string;
  children: (items: readonly T[]) => ReactNode;
}) {
  const { t } = useTranslation();
  if (state.isPending) {
    return (
      <p role="status" className="p-4 text-sm text-text-muted">
        {t('common.loading')}
      </p>
    );
  }
  if (state.isError || !items) {
    return (
      <div className="space-y-2 p-4">
        <p className="text-sm text-text-muted">{errorText}</p>
        <Button variant="outline" onClick={() => void state.refetch()}>
          {t('common.retry')}
        </Button>
      </div>
    );
  }
  if (!items.length) return <p className="p-4 text-sm text-text-muted">{empty}</p>;
  return <>{children(items)}</>;
}

function activityLabel(entry: AuditEntry, t: (key: string, fallback?: string) => string): string {
  const action = entry.action.startsWith('rpc:')
    ? `${t('audit.action.rpc')} ${entry.action.slice(4)}`
    : t(`audit.action.${entry.action}`, entry.action);
  const table = entry.table_name ? t(`audit.tables.${entry.table_name}`, entry.table_name) : '';
  return table ? `${action} · ${table}` : action;
}

export function AdminSystemSection({
  estateId,
  access,
  denies,
}: {
  estateId: string;
  access: DashboardAccess;
  denies: readonly PageDeny[];
}) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const userId = session?.user.id ?? '';
  const ready = Boolean(estateId && userId);
  // Same cache scoping as the rest of the dashboard: never reuse numbers across sessions or MFA upgrades.
  const scope = [estateId, userId, claims?.claims_version, claims?.aal] as const;
  const now = new Date();

  const activity = useQuery({
    queryKey: ['admin-home', 'activity', ...scope],
    enabled: ready && access.activity,
    staleTime: STALE_MS,
    queryFn: getRecentActivity,
  });
  const jobs = useQuery({
    queryKey: ['admin-home', 'jobs', estateId, ...scope],
    enabled: ready && access.system,
    staleTime: STALE_MS,
    queryFn: () => getJobHealth(estateId),
  });
  const alerts = useQuery({
    queryKey: ['admin-home', 'alerts', ...scope],
    enabled: ready && access.system,
    staleTime: STALE_MS,
    queryFn: getRecentSecurityAlerts,
  });
  const accounts = useQuery({
    queryKey: ['admin-home', 'accounts', estateId, ...scope],
    enabled: ready && access.system,
    staleTime: STALE_MS,
    queryFn: () => getAccountSummary(estateId),
  });

  const canOpen = (path: string) => canAccessPath('admin', claims, path, denies);
  const auditLink = canOpen('/admin/audit');
  const rolesLink = canOpen('/admin/pengaturan/peran');
  const failedJobs = jobs.data?.failed;
  const alertCount = alerts.data?.length;

  return (
    <section aria-labelledby="admin-system" className="space-y-4">
      <h2 id="admin-system" className="text-lg font-bold text-text">
        {t('adminHome.system.title')}
      </h2>

      {access.system ? (
        <StatGrid>
          <StatCard
            label={t('adminHome.system.staff')}
            value={<span className="num">{accounts.data?.staffAccounts ?? '–'}</span>}
            hint={t('adminHome.system.staffHint')}
            icon={Users}
          />
          <StatCard
            label={t('adminHome.system.customRoles')}
            value={<span className="num">{accounts.data?.customRoles ?? '–'}</span>}
            hint={
              rolesLink ? (
                <Link
                  to="/admin/pengaturan/peran"
                  className="sp-focus font-semibold text-action underline"
                >
                  {t('adminHome.system.manageRoles')}
                </Link>
              ) : (
                t('adminHome.system.customRolesHint')
              )
            }
            icon={ShieldCheck}
          />
          <StatCard
            label={t('adminHome.system.alerts', { count: ALERT_WINDOW_DAYS })}
            value={<span className="num">{alertCount ?? '–'}</span>}
            hint={
              alertCount === 0 ? t('adminHome.system.alertsNone') : t('adminHome.system.alertsHint')
            }
            icon={ShieldAlert}
            tone={alertCount ? 'warning' : 'success'}
          />
          <StatCard
            label={t('adminHome.system.jobsFailed')}
            value={<span className="num">{failedJobs ?? '–'}</span>}
            hint={failedJobs === 0 ? t('adminHome.system.jobsOk') : t('adminHome.system.jobsHint')}
            icon={HeartPulse}
            tone={failedJobs ? 'danger' : 'success'}
          />
        </StatGrid>
      ) : null}

      <div className={cn('grid gap-6 xl:items-start', access.system ? 'xl:grid-cols-3' : 'xl:grid-cols-1')}>
        {access.activity ? (
          <DataPanel
            headingId="admin-activity"
            title={t('adminHome.system.activity')}
            flush
            actions={
              auditLink ? (
                <Button asChild variant="ghost" size="sm" className="min-h-11">
                  <Link to="/admin/audit">{t('adminHome.system.activityAll')}</Link>
                </Button>
              ) : null
            }
          >
            <PanelBody
              state={activity}
              items={activity.data}
              empty={t('adminHome.system.activityEmpty')}
              errorText={t('adminHome.system.activityError')}
            >
              {(items) => (
                <ul className="divide-y divide-divider">
                  {items.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex min-h-14 flex-col justify-center gap-0.5 px-4 py-3 sm:px-5"
                    >
                      <span className="text-base font-semibold break-words text-text">
                        {activityLabel(entry, (key, fallback) => t(key, fallback ?? key))}
                      </span>
                      <span className="text-sm text-text-muted">
                        {entry.actor_name ?? t('audit.unknown_actor')} ·{' '}
                        <time dateTime={entry.created_at} title={formatDateTime(entry.created_at)}>
                          {relativeTime(entry.created_at, now)}
                        </time>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </PanelBody>
          </DataPanel>
        ) : null}

        {access.system ? (
          <>
            <DataPanel
              headingId="admin-jobs"
              title={t('adminHome.system.jobs')}
              description={t('adminHome.system.jobsLead')}
              flush
            >
              <PanelBody
                state={jobs}
                items={jobs.data?.jobs}
                empty={t('adminHome.system.jobsEmpty')}
                errorText={t('adminHome.system.jobsError')}
              >
                {(items) => (
                  <ul className="max-h-96 divide-y divide-divider overflow-y-auto">
                    {items.map((job) => (
                      <li
                        key={job.name}
                        className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 sm:px-5"
                      >
                        <span className="min-w-0">
                          <span className="block text-base font-semibold break-words text-text">
                            {t(`adminHome.system.jobNames.${job.name}`, humanizeJob(job.name))}
                          </span>
                          <span className="text-sm text-text-muted">
                            <time dateTime={job.startedAt} title={formatDateTime(job.startedAt)}>
                              {relativeTime(job.startedAt, now)}
                            </time>
                          </span>
                        </span>
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold',
                            JOB_TONE[job.status],
                          )}
                        >
                          {t(`adminHome.system.jobStatus.${job.status}`)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </PanelBody>
            </DataPanel>

            <DataPanel
              headingId="admin-alerts"
              title={t('adminHome.system.alertsTitle')}
              description={t('adminHome.system.alertsLead', { count: ALERT_WINDOW_DAYS })}
              flush
              actions={
                auditLink ? (
                  <Button asChild variant="ghost" size="sm" className="min-h-11">
                    <Link to="/admin/audit">{t('adminHome.system.activityAll')}</Link>
                  </Button>
                ) : null
              }
            >
              <PanelBody
                state={alerts}
                items={alerts.data}
                empty={t('adminHome.system.alertsNone')}
                errorText={t('adminHome.system.alertsError')}
              >
                {(items) => (
                  <ul className="divide-y divide-divider">
                    {items.slice(0, ALERT_SHOW).map((alert) => (
                      <li
                        key={alert.alert_key}
                        className="flex min-h-14 flex-col justify-center gap-1 px-4 py-3 sm:px-5"
                      >
                        <span className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              'rounded-full px-2.5 py-0.5 text-xs font-semibold',
                              SEVERITY_TONE[alert.severity],
                            )}
                          >
                            {t(`audit.alerts.severity.${alert.severity}`)}
                          </span>
                          <span className="text-base font-semibold break-words text-text">
                            {t(`audit.alerts.kind.${alert.kind}.title`, alert.kind)}
                          </span>
                        </span>
                        <span className="text-sm text-text-muted">
                          {alert.actor_name ?? t('audit.unknown_actor')} · {alert.event_count}×
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </PanelBody>
            </DataPanel>
          </>
        ) : null}
      </div>
    </section>
  );
}
