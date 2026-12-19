import { CHANNELS, CHANNELS_VERSION, isChannelKey, type ChannelKey } from './channels';
import { toInt, type Env } from './env';
import { getAccessToken, parseServiceAccount, sendFcmMessage, type PushMessage } from './fcm';
import { MemoryKV, type KVLike } from './kv';
import { allow } from './rateLimit';
import {
  getUser,
  listOwnAndroidTokens,
  SupabaseUnauthorizedError,
  unregisterToken,
  type SupabaseCaller,
} from './supabase';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface Deps {
  fetch: FetchLike;
  now: () => number;
  randomId: () => string;
  fcmEndpoint?: string;
}

export const defaultDeps: Deps = {
  fetch: (input, init) => fetch(input, init),
  now: () => Date.now(),
  randomId: () => crypto.randomUUID(),
};

/** Push tests per user per window (soft limit, see rateLimit.ts). */
export const PUSH_TEST_LIMIT = 3;
export const PUSH_TEST_WINDOW_SECONDS = 600;
const MAX_BODY_BYTES = 1024;

// Without a KV binding (e.g. a quick `wrangler dev`) fall back to memory for this isolate.
const fallbackKv = new MemoryKV();

const BASE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

function json(status: number, body: unknown, cacheControl = 'no-store'): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...BASE_HEADERS, 'Cache-Control': cacheControl },
  });
}

const fail = (status: number, error: string) => json(status, { error });

/** Edge API for the SatuPagar Android app. Routes are listed in docs-mobile/07-api-backend-mobile.md. */
export async function handle(
  request: Request,
  env: Env,
  deps: Deps = defaultDeps,
): Promise<Response> {
  const { pathname } = new URL(request.url);
  const route = ROUTES[pathname];
  if (!route) return fail(404, 'common.not_found');
  if (request.method !== route.method) return fail(405, 'common.method_not_allowed');
  try {
    return await route.run(request, env, deps);
  } catch (error) {
    // No request data or tokens in logs (docs/05-security.md §8).
    console.error(
      JSON.stringify({ fn: 'edge', route: pathname, event: 'unhandled', message: String(error) }),
    );
    return fail(500, 'common.unexpected');
  }
}

const ROUTES: Record<
  string,
  { method: string; run: (request: Request, env: Env, deps: Deps) => Promise<Response> }
> = {
  '/healthz': {
    method: 'GET',
    run: async (_r, env) => json(200, { ok: true, env: env.APP_ENV ?? 'local' }),
  },
  '/v1/app/config': { method: 'GET', run: async (_r, env) => appConfig(env) },
  '/v1/push/test': { method: 'POST', run: pushTest },
};

/** Public, read before login: force-update and maintenance switches. */
function appConfig(env: Env): Response {
  const maintenance = env.MAINTENANCE_MESSAGE?.trim();
  return json(
    200,
    {
      min_android_version_code: toInt(env.MIN_ANDROID_VERSION_CODE),
      latest_android_version_code: toInt(env.LATEST_ANDROID_VERSION_CODE),
      latest_android_version_name: env.LATEST_ANDROID_VERSION_NAME ?? '',
      play_store_url: env.PLAY_STORE_URL ?? '',
      maintenance: maintenance ? { message: maintenance } : null,
      notification_channels_version: CHANNELS_VERSION,
    },
    'public, max-age=300',
  );
}

const TEST_TEXT: Record<ChannelKey, { title: string; body: string }> = {
  panic: {
    title: 'UJI ALARM DARURAT',
    body: 'Ini hanya uji. Tidak ada kejadian darurat. Tekan untuk mematikan alarm.',
  },
  security: {
    title: 'Uji notifikasi: Tamu & keamanan',
    body: 'HP Anda seharusnya berbunyi dan bergetar.',
  },
  billing: { title: 'Uji notifikasi: Tagihan', body: 'HP Anda seharusnya berbunyi dan bergetar.' },
  general: {
    title: 'Uji notifikasi: Info & kegiatan',
    body: 'HP Anda seharusnya berbunyi dan bergetar.',
  },
};

async function readChannel(request: Request): Promise<ChannelKey | null> {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return null;
  if (!text.trim()) return 'general';
  try {
    const parsed = JSON.parse(text) as { channel?: unknown };
    if (parsed.channel === undefined) return 'general';
    return isChannelKey(parsed.channel) ? parsed.channel : null;
  } catch {
    return null;
  }
}

/**
 * Sends a test push on one channel to the caller's own Android devices, so a user (or a
 * security officer during onboarding) can check sound and vibration. Only ever targets devices
 * that RLS lets the caller read: their own.
 */
async function pushTest(request: Request, env: Env, deps: Deps): Promise<Response> {
  const supabaseUrl = env.SUPABASE_URL?.replace(/\/+$/, '');
  if (!supabaseUrl || !env.SUPABASE_ANON_KEY) return fail(503, 'common.not_configured');
  const sa = parseServiceAccount(env.FCM_SERVICE_ACCOUNT_JSON);
  if (!sa) return fail(503, 'push.not_configured');

  const jwt = /^Bearer\s+(\S+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!jwt) return fail(401, 'auth.unauthorized');

  const channelKey = await readChannel(request);
  if (!channelKey) return fail(400, 'common.invalid_input');

  const caller: SupabaseCaller = {
    url: supabaseUrl,
    anonKey: env.SUPABASE_ANON_KEY,
    jwt,
    fetch: deps.fetch,
  };
  let userId: string;
  try {
    userId = (await getUser(caller)).id;
  } catch (error) {
    if (error instanceof SupabaseUnauthorizedError) return fail(401, 'auth.unauthorized');
    return fail(502, 'common.upstream');
  }

  const kv: KVLike = env.EDGE_KV ?? fallbackKv;
  if (!(await allow(kv, `rl:push-test:${userId}`, PUSH_TEST_LIMIT, PUSH_TEST_WINDOW_SECONDS))) {
    return fail(429, 'common.rate_limited');
  }

  let tokens: string[];
  try {
    tokens = await listOwnAndroidTokens(caller, userId);
  } catch (error) {
    if (error instanceof SupabaseUnauthorizedError) return fail(401, 'auth.unauthorized');
    return fail(502, 'common.upstream');
  }
  if (tokens.length === 0) return fail(409, 'push.no_device');

  let accessToken: string;
  try {
    accessToken = await getAccessToken(sa, {
      fetch: deps.fetch,
      kv,
      nowSeconds: Math.floor(deps.now() / 1000),
    });
  } catch {
    return fail(502, 'push.provider_error');
  }

  const channel = CHANNELS[channelKey];
  const text = TEST_TEXT[channelKey];
  const results = await Promise.all(
    tokens.map(async (token) => {
      const message: PushMessage = {
        token,
        ...text,
        notificationId: `test-${deps.randomId()}`,
        category: channelKey === 'panic' ? 'panic' : 'system',
        priority: channel.urgent ? 'high' : 'normal',
        type: channelKey === 'panic' ? 'panic_test' : 'push_test',
        channel,
      };
      const result = await sendFcmMessage(sa.project_id, accessToken, message, {
        fetch: deps.fetch,
        endpoint: deps.fcmEndpoint,
      });
      if (!result.ok && result.invalidToken) {
        return (await unregisterToken(caller, token).catch(() => false)) ? 'removed' : 'failed';
      }
      return result.ok ? 'sent' : 'failed';
    }),
  );

  return json(200, {
    channel: channel.id,
    sent: results.filter((r) => r === 'sent').length,
    failed: results.filter((r) => r === 'failed').length,
    removed: results.filter((r) => r === 'removed').length,
  });
}
