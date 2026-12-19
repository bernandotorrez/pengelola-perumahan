// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CHANNELS, channelForCategory } from './channels';
import {
  buildFcmBody,
  getAccessToken,
  parseServiceAccount,
  sendFcmMessage,
  signAssertion,
} from './fcm';
import { MemoryKV } from './kv';

async function makeServiceAccount(tokenUri = 'https://oauth2.example/token') {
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
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(binary)}\n-----END PRIVATE KEY-----\n`;
  return {
    sa: {
      client_email: 'push@test.iam',
      private_key: pem,
      project_id: 'satupagar-test',
      token_uri: tokenUri,
    },
    publicKey: pair.publicKey,
  };
}

const fromBase64Url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

describe('channels', () => {
  it('maps categories to channels', () => {
    expect(channelForCategory('panic').id).toBe('panic_v1');
    expect(channelForCategory('visitor').id).toBe('security_v1');
    expect(channelForCategory('payment').id).toBe('billing_v1');
    expect(channelForCategory('announcement').id).toBe('general_v1');
    expect(channelForCategory(null).id).toBe('general_v1');
  });

  it('gives every channel a vibration pattern and an importance that vibrates', () => {
    for (const channel of Object.values(CHANNELS)) {
      expect(channel.vibrationPattern.length % 2).toBe(0);
      expect(channel.vibrationPattern.length).toBeGreaterThanOrEqual(2);
      expect(channel.importance).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('parseServiceAccount', () => {
  it('rejects missing fields and fills token_uri', () => {
    expect(parseServiceAccount('')).toBeNull();
    expect(parseServiceAccount('{"client_email":"a"}')).toBeNull();
    expect(parseServiceAccount('not json')).toBeNull();
    expect(
      parseServiceAccount('{"client_email":"a","private_key":"k","project_id":"p"}')?.token_uri,
    ).toBe('https://oauth2.googleapis.com/token');
  });
});

describe('signAssertion', () => {
  it('produces an RS256 JWT that verifies', async () => {
    const { sa, publicKey } = await makeServiceAccount();
    const jwt = await signAssertion(sa, 1_800_000_000);
    const [header, claims, signature] = jwt.split('.');
    const ok = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      publicKey,
      fromBase64Url(signature!),
      new TextEncoder().encode(`${header}.${claims}`),
    );
    expect(ok).toBe(true);
    const decoded = JSON.parse(new TextDecoder().decode(fromBase64Url(claims!)));
    expect(decoded).toMatchObject({ iss: sa.client_email, aud: sa.token_uri, iat: 1_800_000_000 });
  });
});

describe('getAccessToken', () => {
  it('caches the token in KV', async () => {
    const { sa } = await makeServiceAccount();
    let calls = 0;
    const fetchMock = async (_url: string, init?: RequestInit) => {
      calls += 1;
      const form = init?.body as URLSearchParams;
      expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
      return Response.json({ access_token: 'ya29.test' });
    };
    const kv = new MemoryKV();
    for (let i = 0; i < 2; i += 1) {
      await expect(getAccessToken(sa, { fetch: fetchMock, kv, nowSeconds: 1 })).resolves.toBe(
        'ya29.test',
      );
    }
    expect(calls).toBe(1);
  });
});

describe('buildFcmBody', () => {
  it('sends normal categories as notifications on their channel', () => {
    const { message } = buildFcmBody({
      token: 't',
      title: 'Tagihan terbit',
      body: 'Rp 150.000',
      notificationId: 'n1',
      category: 'billing',
      link: '/tagihan',
    });
    expect(message.notification).toEqual({ title: 'Tagihan terbit', body: 'Rp 150.000' });
    expect(message.android).toEqual({
      priority: 'NORMAL',
      ttl: '86400s',
      notification: { channel_id: 'billing_v1', sound: 'default' },
    });
    expect(message.data).toMatchObject({
      link: '/tagihan',
      channel_id: 'billing_v1',
      category: 'billing',
    });
  });

  it('sends panic as a high-priority data-only message', () => {
    const { message } = buildFcmBody({
      token: 't',
      title: 'DARURAT',
      body: 'C-12',
      notificationId: 'n2',
      category: 'panic',
      priority: 'critical',
      type: 'panic',
    });
    expect('notification' in message).toBe(false);
    expect(message.android).toEqual({ priority: 'HIGH', ttl: '120s' });
    expect(message.data).toMatchObject({
      title: 'DARURAT',
      body: 'C-12',
      type: 'panic',
      channel_id: 'panic_v1',
    });
  });

  it('marks high-priority messages urgent on any channel', () => {
    const { message } = buildFcmBody({
      token: 't',
      title: 'a',
      body: 'b',
      notificationId: 'n',
      priority: 'high',
    });
    expect(message.android.priority).toBe('HIGH');
  });
});

describe('sendFcmMessage', () => {
  const send = (status: number, body: unknown) =>
    sendFcmMessage(
      'p',
      'at',
      { token: 't', title: 'a', body: 'b', notificationId: 'n' },
      {
        fetch: async (url, init) => {
          expect(url).toBe('https://fcm.googleapis.com/v1/projects/p/messages:send');
          expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer at');
          return new Response(JSON.stringify(body), { status });
        },
      },
    );

  it('reports success', async () => {
    await expect(send(200, { name: 'x' })).resolves.toEqual({ ok: true });
  });

  it('flags dead tokens', async () => {
    await expect(
      send(404, { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }),
    ).resolves.toEqual({ ok: false, error: 'fcm_404_unregistered', invalidToken: true });
  });

  it('does not disable tokens on a rejected payload', async () => {
    await expect(
      send(400, {
        error: { status: 'INVALID_ARGUMENT', details: [{ errorCode: 'INVALID_ARGUMENT' }] },
      }),
    ).resolves.toMatchObject({ ok: false, invalidToken: false });
  });
});
