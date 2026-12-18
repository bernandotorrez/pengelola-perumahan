import * as Sentry from '@sentry/react';

const PII_KEY_PATTERN =
  /^(nik|nik_masked|kk|kk_number|kk_number_masked|phone|no_hp|visitor_name|visitor_phone|vehicle_plate|email|password|kata_sandi|token|secret|authorization|cookie|set-cookie)$/i;

const NIK_OR_KK_INLINE_PATTERN = /\b\d{16}\b/g;
// Account activation links carry a 43 character token in the fragment: /aktivasi#t=<token>.
const ACTIVATION_LINK_PATTERN = /(\/aktivasi#t=)[A-Za-z0-9_-]{20,}/g;
const VISITOR_LINK_PATTERN = /(\/g\/|\/visitor-pass-public\?token=)[A-Za-z0-9_-]{22}/g;

export function scrubPiiString(value: string): string {
  return value
    .replace(VISITOR_LINK_PATTERN, '$1[Filtered]')
    .replace(ACTIVATION_LINK_PATTERN, '$1[Filtered]')
    .replace(NIK_OR_KK_INLINE_PATTERN, '[NIK_REDACTED]');
}

export function scrubPii<T>(value: T, depth = 0): T {
  if (depth > 8 || value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return scrubPiiString(value) as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => scrubPii(item, depth + 1)) as T;
  }

  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const next: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(record)) {
      if (PII_KEY_PATTERN.test(key)) {
        next[key] = '[Filtered]';
      } else {
        next[key] = scrubPii(val, depth + 1);
      }
    }
    return next as T;
  }

  return value;
}

export function scrubSentryEvent(event: Sentry.ErrorEvent): Sentry.ErrorEvent {
  const scrubbed: Sentry.ErrorEvent = { ...event };

  if (scrubbed.user) {
    scrubbed.user = scrubbed.user.id ? { id: String(scrubbed.user.id) } : {};
  }

  if (scrubbed.request) {
    scrubbed.request = scrubPii(scrubbed.request);
  }

  if (scrubbed.extra) {
    scrubbed.extra = scrubPii(scrubbed.extra);
  }

  if (scrubbed.contexts) {
    scrubbed.contexts = scrubPii(scrubbed.contexts);
  }

  if (scrubbed.tags) {
    scrubbed.tags = scrubPii(scrubbed.tags);
  }

  if (scrubbed.breadcrumbs) {
    scrubbed.breadcrumbs = scrubbed.breadcrumbs.map((crumb) => ({
      ...crumb,
      message: typeof crumb.message === 'string' ? scrubPiiString(crumb.message) : crumb.message,
      data: crumb.data ? scrubPii(crumb.data) : crumb.data,
    }));
  }

  if (scrubbed.exception?.values) {
    scrubbed.exception = {
      ...scrubbed.exception,
      values: scrubbed.exception.values.map((ex) => ({
        ...ex,
        value: typeof ex.value === 'string' ? scrubPiiString(ex.value) : ex.value,
      })),
    };
  }

  if (typeof scrubbed.message === 'string') {
    scrubbed.message = scrubPiiString(scrubbed.message);
  }

  return scrubbed;
}

export function initSentry(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) {
    return;
  }

  Sentry.init({
    dsn,
    environment: import.meta.env.VITE_APP_ENV || import.meta.env.MODE,
    beforeBreadcrumb(crumb) {
      return {
        ...crumb,
        message: typeof crumb.message === 'string' ? scrubPiiString(crumb.message) : crumb.message,
        data: crumb.data ? scrubPii(crumb.data) : crumb.data,
      };
    },
    beforeSend(event) {
      return scrubSentryEvent(event);
    },
  });
}
