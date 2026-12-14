import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BellRing,
  CircleCheck,
  Clock,
  Flame,
  HeartPulse,
  ShieldAlert,
  Siren,
  TriangleAlert,
  Users,
} from '@/components/icons';
import { useAuth } from '@/features/auth/useAuth';
import type { PanicListItem } from '@/features/panic-response/api';
import {
  useOpenPanicIncidents,
  usePanicRealtime,
} from '@/features/panic-response/usePanicResponse';
import { useTenantName } from '@/features/tenant/TenantProvider';
import { useVisitorLogsRealtime } from '@/features/visitors/useVisitorLogsRealtime';
import { listInsideVisitors } from '@/features/visitors/visitorGateApi';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import styles from './SecurityTvPage.module.css';
import { useAlarm } from './useAlarm';
import { useClock, useFullscreen, useWakeLock } from './useKioskScreen';

const typeIcons = {
  fire: Flame,
  crime: ShieldAlert,
  medical: HeartPulse,
  general: Siren,
  other: TriangleAlert,
} satisfies Record<PanicListItem['type'], typeof Siren>;

const clockFormat = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Asia/Jakarta',
});
const dateFormat = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Asia/Jakarta',
});

function minutesSince(timestamp: string, now: number) {
  return Math.max(0, Math.floor((now - Date.parse(timestamp)) / 60_000));
}

export function SecurityTvPage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const estateName = useTenantName();
  const now = useClock();
  const fullscreen = useFullscreen();
  useWakeLock();
  usePanicRealtime();
  useVisitorLogsRealtime(estateId, session?.user.id);

  const incidents = useOpenPanicIncidents();
  const inside = useQuery({
    queryKey: ['visitors-inside', estateId, session?.user.id],
    enabled: Boolean(estateId),
    queryFn: listInsideVisitors,
    refetchInterval: 5_000,
    refetchIntervalInBackground: true,
  });

  const open = incidents.data ?? [];
  const unattended = open.filter((incident) => incident.status === 'active');
  const alarming = open.length > 0;
  const alarm = useAlarm(unattended.length > 0);
  const [promptSkipped, setPromptSkipped] = useState(false);
  const promptButton = useRef<HTMLButtonElement>(null);
  // Ask for the click that unlocks sound as soon as the page opens, and again if an emergency
  // starts while sound is still off or the browser stopped the audio.
  const showPrompt = !alarm.enabled && (!promptSkipped || alarming || alarm.blocked);
  useEffect(() => {
    if (showPrompt) promptButton.current?.focus();
  }, [showPrompt]);

  async function enableSound() {
    await alarm.enable();
    if (!fullscreen.active) fullscreen.toggle();
  }
  const visitors = inside.data ?? [];
  const overdue = visitors.filter((guest) => guest.overdue);
  const connectionLost = incidents.isError || inside.isError;
  // Light by default; while an emergency is open the whole screen turns red with white text.
  const chip = alarming
    ? 'bg-white/15 text-white hover:bg-white/25'
    : 'border border-border-control bg-surface text-text hover:bg-surface-subtle';
  const panel = alarming ? 'bg-white/10' : 'border border-divider bg-surface shadow-sm';

  return (
    <div
      className={cn(
        'fixed inset-0 overflow-auto p-6 md:p-10',
        alarming ? `${styles.alarm} text-white` : 'bg-surface-subtle text-text',
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xl font-semibold opacity-80">{t('securityTv.subtitle')}</p>
          <h1 className="text-3xl font-bold md:text-4xl">{estateName ?? 'SatuPagar'}</h1>
        </div>
        <div className="text-right">
          <p className="text-5xl font-bold tabular-nums md:text-6xl" aria-hidden="true">
            {clockFormat.format(now)}
          </p>
          <p className="text-lg opacity-80">{dateFormat.format(now)}</p>
        </div>
      </header>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {alarm.enabled ? (
          <>
            <p className={cn('rounded-full px-4 py-2 text-base font-semibold', chip)}>
              {t('securityTv.sound_on')}
            </p>
            <button
              type="button"
              onClick={alarm.test}
              disabled={alarm.testing || unattended.length > 0}
              className={cn(
                'sp-focus min-h-14 rounded-xl px-6 py-3 text-lg font-semibold disabled:opacity-60',
                chip,
              )}
            >
              {alarm.testing ? t('securityTv.testing_sound') : t('securityTv.test_sound')}
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => void alarm.enable()}
            className={cn(
              'sp-focus inline-flex min-h-14 items-center gap-2 rounded-xl px-6 py-3 text-lg font-bold',
              alarming ? 'bg-white text-red-800' : 'bg-action text-on-action hover:bg-action-hover',
            )}
          >
            <BellRing className="size-6" aria-hidden="true" />
            {t('securityTv.enable_sound')}
          </button>
        )}
        <button
          type="button"
          onClick={fullscreen.toggle}
          className={cn('sp-focus min-h-14 rounded-xl px-6 py-3 text-lg font-semibold', chip)}
        >
          {fullscreen.active ? t('securityTv.exit_fullscreen') : t('securityTv.fullscreen')}
        </button>
        {alarm.blocked && (
          <p role="status" className="text-base font-semibold">
            {t('securityTv.sound_blocked')}
          </p>
        )}
        {!alarm.enabled && alarming && (
          <p role="alert" className="text-base font-bold">
            {t('securityTv.sound_needed')}
          </p>
        )}
      </div>

      {connectionLost && (
        <p
          role="alert"
          className="mt-4 rounded-xl bg-amber-400 px-5 py-3 text-lg font-bold text-black"
        >
          {t('securityTv.connection_lost')}
        </p>
      )}

      <main className="mt-6 space-y-8">
        <section aria-labelledby="tv-incidents" aria-live="assertive">
          <h2 id="tv-incidents" className="sr-only">
            {t('securityTv.incidents')}
          </h2>
          {open.length === 0 ? (
            <p
              className={cn(
                'flex items-center gap-3 rounded-2xl px-6 py-5 text-2xl font-semibold',
                panel,
              )}
            >
              <CircleCheck className="size-8 text-emerald-600" aria-hidden="true" />
              {t('securityTv.no_incident')}
            </p>
          ) : (
            <ul className="space-y-4">
              {open.map((incident) => {
                const Icon = typeIcons[incident.type] ?? Siren;
                const waiting = incident.status === 'active';
                return (
                  <li key={incident.id} className="rounded-3xl bg-black/45 p-6 md:p-8">
                    <div className="flex flex-wrap items-center gap-5">
                      <Icon className="size-20 shrink-0 md:size-28" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="text-4xl font-extrabold uppercase tracking-wide md:text-6xl">
                          {t('securityTv.emergency')}
                        </p>
                        <p className="mt-1 text-3xl font-bold md:text-5xl">
                          {incident.unit_label} · RT {String(incident.rt_number).padStart(2, '0')}
                        </p>
                        <p className="mt-2 text-2xl font-semibold md:text-3xl">
                          {t(`residentEmergency.types.${incident.type}`)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-2xl font-bold md:text-3xl">
                          {waiting
                            ? t('securityTv.unattended')
                            : t('securityTv.handled_by', { name: incident.acknowledged_by_name })}
                        </p>
                        <p className="mt-1 text-xl opacity-90">
                          {t('securityTv.since', {
                            time: formatDateTime(incident.triggered_at),
                            minutes: minutesSince(incident.triggered_at, now),
                          })}
                        </p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="tv-visitors" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 id="tv-visitors" className="flex items-center gap-3 text-3xl font-bold">
              <Users className="size-9" aria-hidden="true" />
              {t('securityTv.visitors_inside')}
            </h2>
            <div className="flex gap-4 text-xl font-semibold">
              <p className={cn('rounded-xl px-5 py-3', panel)}>
                {t('securityTv.count_inside', { count: visitors.length })}
              </p>
              <p
                className={cn(
                  'rounded-xl px-5 py-3',
                  overdue.length > 0 ? 'bg-amber-400 text-black' : panel,
                )}
              >
                {t('securityTv.count_overdue', { count: overdue.length })}
              </p>
            </div>
          </div>

          {inside.isPending ? (
            <p role="status" className="text-xl">
              {t('common.loading')}
            </p>
          ) : visitors.length === 0 ? (
            <p className={cn('rounded-2xl px-6 py-5 text-xl', panel)}>
              {t('securityTv.visitors_empty')}
            </p>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {visitors.map((guest) => (
                <li
                  key={guest.id}
                  className={cn(
                    'rounded-2xl px-5 py-4',
                    guest.overdue ? 'bg-amber-400 text-black' : panel,
                  )}
                >
                  <p className="break-words text-2xl font-bold">
                    {guest.visitor_name || t('visitor_gate.unnamed')}
                  </p>
                  <p className="mt-1 text-xl">
                    {t('securityTv.destination', { unit: guest.unit_label })}
                  </p>
                  <p className="mt-1 flex items-center gap-2 text-lg opacity-90">
                    <Clock className="size-5" aria-hidden="true" />
                    {t('securityTv.checked_in', { time: formatDateTime(guest.check_in_at) })}
                    {guest.overdue && (
                      <span className="font-bold">· {t('securityTv.overdue')}</span>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>

      {showPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-6">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tv-sound-title"
            aria-describedby="tv-sound-desc"
            className="w-full max-w-2xl space-y-6 rounded-3xl bg-surface p-8 text-center text-text shadow-2xl md:p-12"
          >
            <BellRing className="mx-auto size-20 text-action" aria-hidden="true" />
            <h2 id="tv-sound-title" className="text-4xl font-bold">
              {t('securityTv.prompt_title')}
            </h2>
            <p id="tv-sound-desc" className="text-2xl text-text-muted">
              {t('securityTv.prompt_body')}
            </p>
            {alarm.blocked && (
              <p role="alert" className="text-xl font-semibold text-danger-text">
                {t('securityTv.sound_blocked')}
              </p>
            )}
            <div className="flex flex-col gap-3">
              <button
                ref={promptButton}
                type="button"
                onClick={() => void enableSound()}
                className="sp-focus min-h-16 rounded-2xl bg-action px-8 py-4 text-2xl font-bold text-on-action hover:bg-action-hover"
              >
                {t('securityTv.prompt_allow')}
              </button>
              {!alarming && (
                <button
                  type="button"
                  onClick={() => setPromptSkipped(true)}
                  className="sp-focus min-h-14 rounded-2xl px-8 py-3 text-xl font-semibold text-text-muted hover:bg-surface-subtle"
                >
                  {t('securityTv.prompt_later')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
