// Firebase Cloud Messaging HTTP v1 for the Flutter Android app, with the notification channel
// contract from ./channels. Signing and error handling follow supabase/functions/_shared/fcm.ts
// (Web Crypto + fetch work the same on Deno and Cloudflare Workers); keep the two in step.

import { channelForCategory, type NotificationChannel } from './channels';
import type { KVLike } from './kv';

export interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id: string;
  token_uri: string;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
export const FCM_ENDPOINT = 'https://fcm.googleapis.com';
/** Google access tokens live 3600 s; cache them a little shorter. */
const ACCESS_TOKEN_TTL_SECONDS = 50 * 60;
/** Statuses after which a token never works again. INVALID_ARGUMENT is excluded on purpose. */
const DEAD_TOKEN_STATUSES = new Set(['UNREGISTERED', 'NOT_FOUND']);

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

/** Signs the RS256 OAuth assertion that Google exchanges for an access token. */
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

/** Returns an OAuth access token, cached in KV so the RSA signature runs ~once per 50 minutes. */
export async function getAccessToken(
  sa: ServiceAccount,
  options: { fetch: FetchLike; kv?: KVLike; nowSeconds: number },
): Promise<string> {
  const cacheKey = `fcm:access_token:${sa.client_email}`;
  const cached = await options.kv?.get(cacheKey);
  if (cached) return cached;

  const assertion = await signAssertion(sa, options.nowSeconds);
  const response = await options.fetch(sa.token_uri, {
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
  // A failed cache write only costs one more signature next time.
  await options.kv
    ?.put(cacheKey, json.access_token, { expirationTtl: ACCESS_TOKEN_TTL_SECONDS })
    .catch(() => undefined);
  return json.access_token;
}

export interface PushMessage {
  token: string;
  title: string;
  body: string;
  notificationId: string;
  /** `notifications.category`; picks the channel unless `channel` is given. */
  category?: string | null;
  /** normal | high | critical */
  priority?: string | null;
  /** In-app route opened on tap, e.g. `/tagihan`. */
  link?: string | null;
  /** Overrides `data.type`, e.g. `panic` or `panic_test`. */
  type?: string | null;
  channel?: NotificationChannel;
}

/**
 * FCM v1 request body for the Flutter Android app.
 *
 * Normal channels send a `notification` block with `android.notification.channel_id`: Android
 * shows it on that channel and vibrates with the channel's pattern even when the app is closed.
 * Data-only channels (panic) put title/body in `data`; the app's background handler shows the
 * full-screen, repeating alarm itself.
 */
export function buildFcmBody(message: PushMessage) {
  const channel = message.channel ?? channelForCategory(message.category);
  const urgent = channel.urgent || message.priority === 'high' || message.priority === 'critical';

  const data: Record<string, string> = {
    notification_id: message.notificationId,
    channel_id: channel.id,
    ...(message.category ? { category: message.category } : {}),
    ...(message.link ? { link: message.link } : {}),
    ...(message.priority ? { priority: message.priority } : {}),
    ...(message.type ? { type: message.type } : {}),
    ...(channel.dataOnly ? { title: message.title, body: message.body } : {}),
  };

  return {
    message: {
      token: message.token,
      ...(channel.dataOnly ? {} : { notification: { title: message.title, body: message.body } }),
      data,
      android: {
        priority: urgent ? 'HIGH' : 'NORMAL',
        ttl: urgent ? '120s' : '86400s',
        ...(channel.dataOnly ? {} : { notification: { channel_id: channel.id, sound: 'default' } }),
      },
    },
  };
}

export type SendResult = { ok: true } | { ok: false; error: string; invalidToken: boolean };

export async function sendFcmMessage(
  projectId: string,
  accessToken: string,
  message: PushMessage,
  options: { fetch: FetchLike; endpoint?: string },
): Promise<SendResult> {
  const endpoint = (options.endpoint ?? FCM_ENDPOINT).replace(/\/+$/, '');
  let response: Response;
  try {
    response = await options.fetch(
      `${endpoint}/v1/projects/${encodeURIComponent(projectId)}/messages:send`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(buildFcmBody(message)),
      },
    );
  } catch {
    return { ok: false, error: 'fcm_network', invalidToken: false };
  }
  if (response.ok) return { ok: true };

  const detail = (await response.json().catch(() => null)) as {
    error?: { status?: string; details?: Array<{ errorCode?: string }> };
  } | null;
  const status =
    detail?.error?.details?.find((d) => d.errorCode)?.errorCode ?? detail?.error?.status ?? '';
  return {
    ok: false,
    error: `fcm_${response.status}${status ? `_${status.toLowerCase()}` : ''}`,
    invalidToken: DEAD_TOKEN_STATUSES.has(status),
  };
}
