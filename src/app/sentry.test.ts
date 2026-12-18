import type { ErrorEvent } from '@sentry/react';
import { describe, expect, it } from 'vitest';
import { scrubPii, scrubSentryEvent } from './sentry';

describe('sentry PII scrubbing', () => {
  it('redacts PII keys recursively while keeping non-sensitive fields', () => {
    const input = {
      unit_code: 'C-12',
      nik: '3201010101010001',
      nested: {
        kk_number: '3201010101019999',
        phone: '6281234567890',
        email: 'warga@kir2.test',
        authorization: 'Bearer secret-token',
      },
    };

    const output = scrubPii(input);
    expect(output).toEqual({
      unit_code: 'C-12',
      nik: '[Filtered]',
      nested: {
        kk_number: '[Filtered]',
        phone: '[Filtered]',
        email: '[Filtered]',
        authorization: '[Filtered]',
      },
    });
  });

  it('keeps visitor links and guest details out of error reports', () => {
    const token = 'AAAAAAAAAAAAAAAAAAAAAA';
    const event = {
      type: undefined,
      request: { url: `https://example.test/g/${token}` },
      breadcrumbs: [{ data: { url: `/functions/v1/visitor-pass-public?token=${token}` } }],
      extra: { visitor_name: 'Tamu Sintetis', visitor_phone: '08000000000' },
    } satisfies ErrorEvent;

    const clean = scrubSentryEvent(event);
    expect(clean.request?.url).toBe('https://example.test/g/[Filtered]');
    expect(clean.breadcrumbs?.[0]?.data?.url).toBe('/functions/v1/visitor-pass-public?token=[Filtered]');
    expect(clean.extra).toEqual({ visitor_name: '[Filtered]', visitor_phone: '[Filtered]' });
  });

  it('keeps account activation links out of error reports', () => {
    const token = 'A'.repeat(43);
    const event = {
      type: undefined,
      message: `Failed at https://kir2.satupagar.web.id/aktivasi#t=${token}`,
      request: { url: `https://kir2.satupagar.web.id/aktivasi#t=${token}` },
      breadcrumbs: [{ message: `navigation to /aktivasi#t=${token}` }],
    } satisfies ErrorEvent;

    const clean = scrubSentryEvent(event);
    expect(clean.message).toBe('Failed at https://kir2.satupagar.web.id/aktivasi#t=[Filtered]');
    expect(clean.request?.url).toBe('https://kir2.satupagar.web.id/aktivasi#t=[Filtered]');
    expect(clean.breadcrumbs?.[0]?.message).toBe('navigation to /aktivasi#t=[Filtered]');
  });

  it('scrubs Sentry user PII, request headers, extras, breadcrumbs, and 16-digit NIKs in errors', () => {
    const event = {
      type: undefined,
      message: 'Failed saving resident 3201010101010001 in estate',
      user: {
        id: 'user-uuid-123',
        email: 'admin@kir2.test',
        username: 'admin',
        ip_address: '10.0.0.1',
      },
      request: {
        headers: {
          authorization: 'Bearer abc',
          'content-type': 'application/json',
        },
        data: {
          nik: '3201010101010001',
          password: 'Password123!',
          unit: 'A-3',
        },
      },
      extra: {
        nik_masked: '3201••••••••0001',
        amount: 150000,
      },
      breadcrumbs: [
        {
          message: 'Lookup NIK 3201010101010001',
          data: { phone: '628111111111', unit: 'C-12' },
        },
      ],
      exception: {
        values: [
          {
            type: 'Error',
            value: 'Duplicate NIK 3201010101010001 detected',
          },
        ],
      },
    } as unknown as ErrorEvent;

    const clean = scrubSentryEvent(event);

    expect(clean.user).toEqual({ id: 'user-uuid-123' });
    expect(clean.message).toBe('Failed saving resident [NIK_REDACTED] in estate');
    expect(clean.request?.headers).toEqual({
      authorization: '[Filtered]',
      'content-type': 'application/json',
    });
    expect(clean.request?.data).toEqual({
      nik: '[Filtered]',
      password: '[Filtered]',
      unit: 'A-3',
    });
    expect(clean.extra).toEqual({
      nik_masked: '[Filtered]',
      amount: 150000,
    });
    expect(clean.breadcrumbs?.[0]?.message).toBe('Lookup NIK [NIK_REDACTED]');
    expect(clean.breadcrumbs?.[0]?.data).toEqual({
      phone: '[Filtered]',
      unit: 'C-12',
    });
    expect(clean.exception?.values?.[0]?.value).toBe('Duplicate NIK [NIK_REDACTED] detected');
  });
});
