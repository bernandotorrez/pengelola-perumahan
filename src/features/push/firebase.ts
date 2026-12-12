import type { FirebaseWebConfig } from './config';

// firebase is only ever imported from here, and only after readFirebaseConfig() returned a config,
// so deployments without push never download or run it.
async function loadMessaging(config: FirebaseWebConfig) {
  const [{ getApp, getApps, initializeApp }, { getMessaging }] = await Promise.all([
    import('firebase/app'),
    import('firebase/messaging'),
  ]);
  const app = getApps().length > 0 ? getApp() : initializeApp({
    apiKey: config.apiKey,
    authDomain: config.authDomain,
    projectId: config.projectId,
    messagingSenderId: config.messagingSenderId,
    appId: config.appId,
  });
  return getMessaging(app);
}

export async function getFcmToken(config: FirebaseWebConfig): Promise<string | null> {
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return null;
  const [messaging, { getToken }] = await Promise.all([
    loadMessaging(config),
    import('firebase/messaging'),
  ]);
  const token = await getToken(messaging, {
    vapidKey: config.vapidKey,
    serviceWorkerRegistration: registration,
  });
  return token || null;
}

export async function deleteFcmToken(config: FirebaseWebConfig): Promise<void> {
  const [messaging, { deleteToken }] = await Promise.all([
    loadMessaging(config),
    import('firebase/messaging'),
  ]);
  await deleteToken(messaging);
}
