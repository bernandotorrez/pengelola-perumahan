// Firebase Cloud Messaging HTTP v1 delivery using a service account (no SDK needed).
// Pure helpers take `fetchImpl` so they can be unit-tested without the network.

export interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id: string;
  token_uri: string;
}

export interface PushMessage {
  token: string;
  title: string;
  body: string;
  /** In-app path or URL opened when the notification is tapped. */
  link?: string | null;
  notificationId: string;
  category?: string;
  /** `high` is for emergencies; everything else is normal priority. */
  priority?: string | null;
}

export type SendResult =
  | { ok: true }
  | { ok: false; error: string; invalidToken: boolean };

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

export function parseServiceAccount(raw: string | undefined | null): ServiceAccount | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    if (!parsed.client_email || !parsed.private_key || !parsed.project_id) return null;
    return {
      client_email: parsed.client_email,
      private_key: parsed.private_key,
      project_id: parsed.project_id,
      token_uri: parsed.token_uri || 'https://oauth2.googleapis.com/token',
    };
  } catch {
    return null;
  }
}

const base64Url = (input: ArrayBuffer | string): string => {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
};

function pemToDer(pem: string): ArrayBuffer {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\\n/g, '')
    .replace(/\s+/g, '');
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

/** Signs the OAuth assertion (RS256) that Google exchanges for an access token. */
export async function signAssertion(sa: ServiceAccount, nowSeconds: number): Promise<string> {
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: FCM_SCOPE,
      aud: sa.token_uri,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  );
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(`${header}.${claims}`),
  );
  return `${header}.${claims}.${base64Url(signature)}`;
}

export async function fetchAccessToken(
  sa: ServiceAccount,
  fetchImpl: FetchLike = fetch,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<string> {
  const assertion = await signAssertion(sa, nowSeconds);
  const response = await fetchImpl(sa.token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!response.ok) throw new Error(`fcm.token_${response.status}`);
  const json = (await response.json()) as { access_token?: string };
  if (!json.access_token) throw new Error('fcm.token_missing');
  return json.access_token;
}

/**
 * Error codes after which a device token will never work again. INVALID_ARGUMENT is deliberately not
 * here: it also means "the payload was rejected", and disabling tokens on it would silence every
 * device because of one bad field in the message.
 */
const DEAD_TOKEN_STATUSES = new Set(['UNREGISTERED', 'NOT_FOUND']);

export function buildFcmBody(message: PushMessage) {
  const urgent = message.priority === 'high' || message.priority === 'critical';
  return {
    message: {
      token: message.token,
      notification: { title: message.title, body: message.body },
      // The click target and priority travel in `data`; the service worker (public/push-handler.js)
      // opens the link and keeps a critical notification on screen. `webpush.fcm_options.link` is not
      // used: FCM only accepts an absolute https URL there, and ours are in-app paths.
      data: {
        notification_id: message.notificationId,
        ...(message.category ? { category: message.category } : {}),
        ...(message.link ? { link: message.link } : {}),
        ...(urgent ? { priority: message.priority } : {}),
      },
      webpush: {
        headers: { Urgency: urgent ? 'high' : 'normal', TTL: urgent ? '120' : '86400' },
      },
      android: { priority: urgent ? 'HIGH' : 'NORMAL' },
    },
  };
}

export async function sendFcmMessage(
  sa: ServiceAccount,
  accessToken: string,
  message: PushMessage,
  fetchImpl: FetchLike = fetch,
): Promise<SendResult> {
  const response = await fetchImpl(
    `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(buildFcmBody(message)),
    },
  );
  if (response.ok) return { ok: true };

  const detail = (await response.json().catch(() => null)) as {
    error?: { status?: string; details?: Array<{ errorCode?: string }> };
  } | null;
  const status =
    detail?.error?.details?.find((d) => d.errorCode)?.errorCode ?? detail?.error?.status ?? '';
  return {
    ok: false,
    error: `fcm_${response.status}${status ? `_${status.toLowerCase()}` : ''}`,
    invalidToken: DEAD_TOKEN_STATUSES.has(status) || response.status === 404,
  };
}
