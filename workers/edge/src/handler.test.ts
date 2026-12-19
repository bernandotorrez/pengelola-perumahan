// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Env } from './env';
import { handle, PUSH_TEST_LIMIT, type Deps } from './handler';
import { MemoryKV } from './kv';

const SUPABASE = 'https://proj.supabase.co';
const USER_ID = '11111111-1111-4111-8111-111111111111';

async function serviceAccountJson() {
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  );
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  let binary = '';
  for (const b of der) binary += String.fromCharCode(b);
  return JSON.stringify({
    client_email: 'push@test.iam',
    private_key: `-----BEGIN PRIVATE KEY-----\n${btoa(binary)}\n-----END PRIVATE KEY-----\n`,
    project_id: 'satupagar-test',
    token_uri: 'https://oauth2.example/token',
  });
}

interface FakeOptions {
  validJwt?: string;
  tokens?: string[];
  fcmStatus?: (token: string) => { status: number; body: unknown };
}

/** Fake upstreams: Supabase Auth + PostgREST, Google OAuth, FCM. Records every call. */
function fakeFetch(options: FakeOptions = {}) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const sentBodies: Array<Record<string, unknown>> = [];
  const fetchImpl = async (url: string, init?: RequestInit): Promise<Response> => {
    calls.push({ url, init });
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
    if (url === `${SUPABASE}/auth/v1/user`) {
      return auth === `Bearer ${options.validJwt ?? 'good-jwt'}`
        ? Response.json({ id: USER_ID })
        : Response.json({ msg: 'invalid' }, { status: 401 });
    }
    if (url.startsWith(`${SUPABASE}/rest/v1/device_tokens?`)) {
      return Response.json((options.tokens ?? ['tok-a']).map((token) => ({ token })));
    }
    if (url === `${SUPABASE}/rest/v1/rpc/unregister_device_token`)
      return new Response(null, { status: 204 });
    if (url === 'https://oauth2.example/token') return Response.json({ access_token: 'ya29.test' });
    if (url.endsWith('/messages:send')) {
      const body = JSON.parse(String(init?.body)) as { message: { token: string } };
      sentBodies.push(body.message as unknown as Record<string, unknown>);
      const result = options.fcmStatus?.(body.message.token) ?? {
        status: 200,
        body: { name: 'm' },
      };
      return Response.json(result.body, { status: result.status });
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  return { fetchImpl, calls, sentBodies };
}

async function setup(options: FakeOptions = {}) {
  const fake = fakeFetch(options);
  const env: Env = {
    APP_ENV: 'test',
    SUPABASE_URL: `${SUPABASE}/`,
    SUPABASE_ANON_KEY: 'anon',
    FCM_SERVICE_ACCOUNT_JSON: await serviceAccountJson(),
    EDGE_KV: new MemoryKV(),
  };
  const deps: Deps = { fetch: fake.fetchImpl, now: () => 1_800_000_000_000, randomId: () => 'id' };
  const pushTest = (body: unknown, jwt = 'good-jwt') =>
    handle(
      new Request('https://edge.test/v1/push/test', {
        method: 'POST',
        headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }),
      env,
      deps,
    );
  return { env, deps, fake, pushTest };
}

describe('routing', () => {
  it('answers health and unknown routes', async () => {
    const { env, deps } = await setup();
    const health = await handle(new Request('https://edge.test/healthz'), env, deps);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true, env: 'test' });

    const missing = await handle(new Request('https://edge.test/nope'), env, deps);
    expect(missing.status).toBe(404);

    const wrongMethod = await handle(new Request('https://edge.test/v1/push/test'), env, deps);
    expect(wrongMethod.status).toBe(405);
  });
});

describe('GET /v1/app/config', () => {
  it('returns version gates and maintenance', async () => {
    const { deps } = await setup();
    const res = await handle(
      new Request('https://edge.test/v1/app/config'),
      {
        MIN_ANDROID_VERSION_CODE: '12',
        LATEST_ANDROID_VERSION_CODE: '15',
        LATEST_ANDROID_VERSION_NAME: '1.3.0',
        MAINTENANCE_MESSAGE: '  Pemeliharaan pukul 23.00  ',
      },
      deps,
    );
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(await res.json()).toEqual({
      min_android_version_code: 12,
      latest_android_version_code: 15,
      latest_android_version_name: '1.3.0',
      play_store_url: '',
      maintenance: { message: 'Pemeliharaan pukul 23.00' },
      notification_channels_version: 1,
    });
  });
});

describe('POST /v1/push/test', () => {
  it('sends to the caller own Android tokens on the chosen channel', async () => {
    const { pushTest, fake } = await setup({ tokens: ['tok-a', 'tok-b'] });
    const res = await pushTest({ channel: 'billing' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ channel: 'billing_v1', sent: 2, failed: 0, removed: 0 });
    expect(fake.sentBodies.map((m) => m.token)).toEqual(['tok-a', 'tok-b']);
    expect(fake.sentBodies[0]).toMatchObject({
      android: { notification: { channel_id: 'billing_v1' } },
    });

    const tokenQuery = fake.calls.find((c) => c.url.includes('/rest/v1/device_tokens?'))!;
    expect(tokenQuery.url).toContain(`user_id=eq.${USER_ID}`);
    expect(tokenQuery.url).toContain('platform=eq.android');
    // The caller's own JWT is forwarded so RLS applies; no service key exists here.
    expect((tokenQuery.init?.headers as Record<string, string>).Authorization).toBe(
      'Bearer good-jwt',
    );
  });

  it('sends the panic test as data-only', async () => {
    const { pushTest, fake } = await setup();
    expect((await pushTest({ channel: 'panic' })).status).toBe(200);
    expect(fake.sentBodies[0]).not.toHaveProperty('notification');
    expect(fake.sentBodies[0]).toMatchObject({
      data: { type: 'panic_test', channel_id: 'panic_v1' },
    });
  });

  it('defaults to the general channel with an empty body', async () => {
    const { pushTest } = await setup();
    expect(await (await pushTest('')).json()).toMatchObject({ channel: 'general_v1', sent: 1 });
  });

  it('rejects missing or invalid sessions', async () => {
    const { pushTest, env, deps } = await setup();
    expect((await pushTest({}, 'bad-jwt')).status).toBe(401);
    const noHeader = await handle(
      new Request('https://edge.test/v1/push/test', { method: 'POST' }),
      env,
      deps,
    );
    expect(noHeader.status).toBe(401);
  });

  it('rejects unknown channels and oversized bodies', async () => {
    const { pushTest } = await setup();
    expect((await pushTest({ channel: 'siren' })).status).toBe(400);
    expect((await pushTest('x'.repeat(2048))).status).toBe(400);
    expect((await pushTest('{not json')).status).toBe(400);
  });

  it('reports a user without Android devices', async () => {
    const { pushTest } = await setup({ tokens: [] });
    const res = await pushTest({});
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'push.no_device' });
  });

  it('rate-limits per user', async () => {
    const { pushTest } = await setup();
    for (let i = 0; i < PUSH_TEST_LIMIT; i += 1) expect((await pushTest({})).status).toBe(200);
    expect((await pushTest({})).status).toBe(429);
  });

  it('removes dead tokens through the owner RPC', async () => {
    const { pushTest, fake } = await setup({
      tokens: ['dead', 'live'],
      fcmStatus: (token) =>
        token === 'dead'
          ? {
              status: 404,
              body: { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } },
            }
          : { status: 200, body: { name: 'm' } },
    });
    expect(await (await pushTest({})).json()).toMatchObject({ sent: 1, removed: 1, failed: 0 });
    const rpc = fake.calls.find((c) => c.url.endsWith('/rpc/unregister_device_token'))!;
    expect(JSON.parse(String(rpc.init?.body))).toEqual({ p_token: 'dead' });
  });

  it('says when push is not configured', async () => {
    const { deps } = await setup();
    const res = await handle(
      new Request('https://edge.test/v1/push/test', {
        method: 'POST',
        headers: { Authorization: 'Bearer good-jwt' },
      }),
      { SUPABASE_URL: SUPABASE, SUPABASE_ANON_KEY: 'anon' },
      deps,
    );
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'push.not_configured' });
  });
});
