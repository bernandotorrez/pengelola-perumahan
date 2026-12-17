import { describe, expect, it } from 'vitest';
import {
  buildFcmBody,
  fetchAccessToken,
  parseServiceAccount,
  sendFcmMessage,
  signAssertion,
  type ServiceAccount,
} from './fcm.ts';

async function makeServiceAccount() {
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
  for (const byte of der) binary += String.fromCharCode(byte);
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(binary).replace(/(.{64})/g, '$1\n')}\n-----END PRIVATE KEY-----\n`;
  const sa: ServiceAccount = {
    client_email: 'push@satupagar.iam.gserviceaccount.com',
    private_key: pem,
    project_id: 'satupagar',
    token_uri: 'https://oauth2.googleapis.com/token',
  };
  return { sa, publicKey: pair.publicKey };
}

const fromBase64Url = (part: string): string =>
  atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='));

describe('FCM helpers', () => {
  it('parses a service account and rejects incomplete or invalid JSON', () => {
    expect(parseServiceAccount(undefined)).toBeNull();
    expect(parseServiceAccount('not json')).toBeNull();
    expect(parseServiceAccount('{"client_email":"a"}')).toBeNull();
    expect(
      parseServiceAccount('{"client_email":"a@b","private_key":"k","project_id":"p"}')?.token_uri,
    ).toBe('https://oauth2.googleapis.com/token');
  });

  it('signs an RS256 assertion that verifies with the public key', async () => {
    const { sa, publicKey } = await makeServiceAccount();
    const jwt = await signAssertion(sa, 1_800_000_000);
    const [header, claims, signature] = jwt.split('.') as [string, string, string];
    expect(JSON.parse(fromBase64Url(header))).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(JSON.parse(fromBase64Url(claims))).toMatchObject({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: sa.token_uri,
      iat: 1_800_000_000,
      exp: 1_800_003_600,
    });
    const raw = Uint8Array.from(fromBase64Url(signature), (c) => c.charCodeAt(0));
    const ok = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      publicKey,
      raw,
      new TextEncoder().encode(`${header}.${claims}`),
    );
    expect(ok).toBe(true);
  });

  it('exchanges the assertion for an access token', async () => {
    const { sa } = await makeServiceAccount();
    const calls: Array<{ url: string; body: string }> = [];
    const token = await fetchAccessToken(sa, async (url, init) => {
      calls.push({ url, body: String(init?.body) });
      return new Response(JSON.stringify({ access_token: 'ya29.test' }), { status: 200 });
    });
    expect(token).toBe('ya29.test');
    expect(calls[0]?.url).toBe(sa.token_uri);
    expect(calls[0]?.body).toContain(
      'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer',
    );
    await expect(
      fetchAccessToken(sa, async () => new Response('{}', { status: 401 })),
    ).rejects.toThrow('fcm.token_401');
  });

  it('builds a message with urgency by priority and a click link', () => {
    const normal = buildFcmBody({
      token: 't',
      title: 'Judul',
      body: 'Isi',
      notificationId: 'n1',
      category: 'billing',
      link: '/tagihan',
    });
    expect(normal.message.webpush.headers.Urgency).toBe('normal');
    // The click target travels in `data` and the service worker opens it. FCM rejects a webpush
    // `fcm_options.link` that is not an absolute https URL, so a relative path must never go there.
    expect(normal.message.data).toEqual({ notification_id: 'n1', category: 'billing', link: '/tagihan' });
    expect(normal.message.webpush).not.toHaveProperty('fcm_options');
    const urgent = buildFcmBody({
      token: 't',
      title: 'x',
      body: 'y',
      notificationId: 'n2',
      priority: 'critical',
    });
    expect(urgent.message.webpush.headers.Urgency).toBe('high');
    expect(urgent.message.android.priority).toBe('HIGH');
    // The service worker keeps a critical notification on screen until it is dismissed.
    expect(urgent.message.data.priority).toBe('critical');
    expect(normal.message.data).not.toHaveProperty('priority');
  });

  it('reports success, dead tokens and transient failures separately', async () => {
    const { sa } = await makeServiceAccount();
    const message = { token: 'dev', title: 'a', body: 'b', notificationId: 'n' };
    const respond = (status: number, errorCode?: string) => async () =>
      new Response(
        JSON.stringify(errorCode ? { error: { status: 'X', details: [{ errorCode }] } } : {}),
        { status },
      );
    expect(await sendFcmMessage(sa, 'tok', message, respond(200))).toEqual({ ok: true });
    expect(await sendFcmMessage(sa, 'tok', message, respond(404, 'UNREGISTERED'))).toEqual({
      ok: false,
      error: 'fcm_404_unregistered',
      invalidToken: true,
    });
    expect(await sendFcmMessage(sa, 'tok', message, respond(503, 'UNAVAILABLE'))).toMatchObject({
      ok: false,
      invalidToken: false,
    });
    // A rejected payload says nothing about the token; disabling it would silence the device for good.
    expect(await sendFcmMessage(sa, 'tok', message, respond(400, 'INVALID_ARGUMENT'))).toEqual({
      ok: false,
      error: 'fcm_400_invalid_argument',
      invalidToken: false,
    });
  });
});
