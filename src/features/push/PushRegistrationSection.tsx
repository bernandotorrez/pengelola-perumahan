import { BellRing } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/useAuth';
import { registerDeviceToken, unregisterDeviceToken } from './api';
import { readFirebaseConfig, type FirebaseWebConfig } from './config';
import { deleteFcmToken, getFcmToken } from './firebase';
import {
  detectPushPlatform,
  disablePush,
  enablePush,
  isPushSupported,
  readRegisteredMarker,
  resolvePushState,
  writeRegisteredMarker,
  type PushState,
} from './registration';

function currentPermission(): NotificationPermission | 'unsupported' {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Device-level push switch shown in the notification preferences. Stays inert without VITE_FIREBASE_*. */
export function PushRegistrationSection() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const userId = session?.user.id ?? '';
  const [config] = useState<FirebaseWebConfig | null>(() => readFirebaseConfig());
  const [state, setState] = useState<PushState>(() =>
    resolvePushState({
      config,
      supported: isPushSupported(),
      permission: currentPermission(),
      registered: userId ? readRegisteredMarker(userId) : false,
    }),
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<'enable_failed' | 'disable_failed' | 'no_service_worker' | null>(
    null,
  );

  async function turnOn(activeConfig: FirebaseWebConfig) {
    setBusy(true);
    setFailure(null);
    const hasWorker = (await navigator.serviceWorker.getRegistration()) !== undefined;
    if (!hasWorker) {
      setFailure('no_service_worker');
      setBusy(false);
      return;
    }
    const result = await enablePush({
      requestPermission: () => Notification.requestPermission(),
      getToken: () => getFcmToken(activeConfig),
      registerToken: (token) =>
        registerDeviceToken(token, detectPushPlatform(navigator.userAgent, isStandalone())),
      markRegistered: () => writeRegisteredMarker(userId, true),
    });
    setBusy(false);
    if (result === 'enabled') {
      setState('on');
      toast.success(t('push.enabled_toast'));
    } else if (result === 'denied') {
      setState('denied');
    } else {
      setFailure('enable_failed');
    }
  }

  async function turnOff(activeConfig: FirebaseWebConfig) {
    setBusy(true);
    setFailure(null);
    const done = await disablePush({
      getToken: () => getFcmToken(activeConfig),
      unregisterToken: unregisterDeviceToken,
      deleteToken: () => deleteFcmToken(activeConfig),
      markUnregistered: () => writeRegisteredMarker(userId, false),
    });
    setBusy(false);
    if (done) {
      setState('off');
      toast.success(t('push.disabled_toast'));
    } else {
      setFailure('disable_failed');
    }
  }

  const description: Record<PushState, string> = {
    unconfigured: t('push.unconfigured'),
    unsupported: t('push.unsupported'),
    denied: t('push.denied'),
    off: t('push.off_description'),
    on: t('push.on_description'),
  };
  const unavailable = state === 'unconfigured' || state === 'unsupported' || state === 'denied';

  return (
    <section aria-labelledby="push-registration-title" className="space-y-3 rounded-xl border border-divider px-3 py-3">
      <h3 id="push-registration-title" className="flex items-center gap-2 text-sm font-semibold text-text">
        <BellRing className="size-4" aria-hidden="true" />
        {t('push.title')}
      </h3>
      {unavailable ? (
        <Alert variant={state === 'denied' ? 'warning' : 'info'}>
          {description[state]}
        </Alert>
      ) : (
        <>
          <p className="text-sm text-text-muted">{description[state]}</p>
          {config ? (
            <Button
              type="button"
              size="sm"
              variant={state === 'on' ? 'outline' : 'primary'}
              loading={busy}
              onClick={() => void (state === 'on' ? turnOff(config) : turnOn(config))}
            >
              {state === 'on' ? t('push.disable') : t('push.enable')}
            </Button>
          ) : null}
        </>
      )}
      {failure ? <Alert variant="danger">{t(`push.${failure}`)}</Alert> : null}
    </section>
  );
}
