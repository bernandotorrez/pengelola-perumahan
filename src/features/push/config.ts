export interface FirebaseWebConfig {
  apiKey: string;
  authDomain?: string;
  projectId: string;
  messagingSenderId: string;
  appId: string;
  vapidKey: string;
}

type Env = Record<string, string | undefined>;

/**
 * Web push is opt-in per deployment. Without every required VITE_FIREBASE_* value the feature
 * stays off and the UI shows "belum dikonfigurasi"; nothing is imported or requested.
 */
export function readFirebaseConfig(env: Env = import.meta.env): FirebaseWebConfig | null {
  const value = (key: string) => env[key]?.trim() || undefined;
  const apiKey = value('VITE_FIREBASE_API_KEY');
  const projectId = value('VITE_FIREBASE_PROJECT_ID');
  const messagingSenderId = value('VITE_FIREBASE_MESSAGING_SENDER_ID');
  const appId = value('VITE_FIREBASE_APP_ID');
  const vapidKey = value('VITE_FIREBASE_VAPID_KEY');
  if (!apiKey || !projectId || !messagingSenderId || !appId || !vapidKey) return null;
  return {
    apiKey,
    authDomain: value('VITE_FIREBASE_AUTH_DOMAIN'),
    projectId,
    messagingSenderId,
    appId,
    vapidKey,
  };
}
