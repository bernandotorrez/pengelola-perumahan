import { describe, expect, it } from 'vitest';
import {
  checkEstateSlug,
  classifyHost,
  estateOrigin,
  estateUrl,
  normalizeBaseDomain,
  platformOrigin,
  resolveTenantSlug,
  type LocationParts,
} from './tenant';

const BASE = 'satupagar.web.id';
const https = (hostname: string, port = ''): LocationParts => ({ protocol: 'https:', hostname, port });
const http = (hostname: string, port = ''): LocationParts => ({ protocol: 'http:', hostname, port });

describe('normalizeBaseDomain', () => {
  it('defaults and tolerates scheme, port and path', () => {
    expect(normalizeBaseDomain(undefined)).toBe('satupagar.web.id');
    expect(normalizeBaseDomain('')).toBe('satupagar.web.id');
    expect(normalizeBaseDomain(' HTTPS://Example.ID:8443/path ')).toBe('example.id');
  });
});

describe('classifyHost', () => {
  it('treats the apex, www and app hosts as the platform', () => {
    for (const host of [BASE, `www.${BASE}`, `app.${BASE}`]) {
      expect(classifyHost(host, BASE)).toMatchObject({ kind: 'platform', slug: null, root: BASE });
    }
  });

  it('reads the slug of <slug>.<base>, ignoring case and a trailing dot', () => {
    expect(classifyHost(`kir2.${BASE}`, BASE)).toMatchObject({ kind: 'tenant', slug: 'kir2', dev: false });
    expect(classifyHost(`KIR2.${BASE}.`, BASE)).toMatchObject({ kind: 'tenant', slug: 'kir2' });
    expect(classifyHost(`pondok-indah.${BASE}`, BASE)).toMatchObject({ slug: 'pondok-indah' });
  });

  it('refuses multi-level and malformed labels under the base domain', () => {
    expect(classifyHost(`a.b.${BASE}`, BASE).kind).toBe('other');
    expect(classifyHost(`x.${BASE}`, BASE).kind).toBe('other');
    expect(classifyHost(`-bad.${BASE}`, BASE).kind).toBe('other');
    expect(classifyHost(`a--b.${BASE}`, BASE).kind).toBe('other');
  });

  it('reads <slug>.localhost as a dev tenant', () => {
    expect(classifyHost('kir2.localhost', BASE)).toMatchObject({
      kind: 'tenant',
      slug: 'kir2',
      root: 'localhost',
      dev: true,
    });
    expect(classifyHost('a.b.localhost', BASE).kind).toBe('other');
  });

  it('classifies localhost and IP addresses as local', () => {
    for (const host of ['localhost', '127.0.0.1', '192.168.1.20', '[::1]', '::1']) {
      expect(classifyHost(host, BASE).kind).toBe('local');
    }
  });

  it('gives unknown hosts no tenant', () => {
    expect(classifyHost('example.com', BASE).kind).toBe('other');
    expect(classifyHost(`kir2.${BASE}.evil.com`, BASE).kind).toBe('other');
    expect(classifyHost(`notsatupagar.web.id`, BASE).kind).toBe('other');
  });

  it('honours a custom base domain', () => {
    expect(classifyHost('kir2.example.id', 'example.id')).toMatchObject({ kind: 'tenant', slug: 'kir2' });
    expect(classifyHost(`kir2.${BASE}`, 'example.id').kind).toBe('other');
  });
});

describe('resolveTenantSlug', () => {
  it('returns the subdomain on real and dev hosts', () => {
    expect(resolveTenantSlug({ hostname: `kir2.${BASE}`, baseDomain: BASE })).toBe('kir2');
    expect(resolveTenantSlug({ hostname: 'demo.localhost', baseDomain: BASE })).toBe('demo');
  });

  it('ignores ?estate= on tenant, platform and unknown hosts', () => {
    expect(resolveTenantSlug({ hostname: `kir2.${BASE}`, search: '?estate=demo' })).toBe('kir2');
    expect(resolveTenantSlug({ hostname: BASE, search: '?estate=demo' })).toBeNull();
    expect(resolveTenantSlug({ hostname: 'example.com', search: '?estate=demo', defaultSlug: 'kir2' })).toBeNull();
  });

  it('has no tenant on the platform host', () => {
    for (const hostname of [BASE, `www.${BASE}`, `app.${BASE}`]) {
      expect(resolveTenantSlug({ hostname, baseDomain: BASE, defaultSlug: 'kir2' })).toBeNull();
    }
  });

  it('uses ?estate= on localhost and IP hosts', () => {
    expect(resolveTenantSlug({ hostname: 'localhost', search: '?estate=demo' })).toBe('demo');
    expect(resolveTenantSlug({ hostname: '127.0.0.1', search: 'estate=Demo' })).toBe('demo');
    expect(resolveTenantSlug({ hostname: '10.0.0.5', search: '?x=1&estate=kir2' })).toBe('kir2');
  });

  it('falls back to the remembered slug, then the build default, else no tenant', () => {
    expect(
      resolveTenantSlug({ hostname: 'localhost', storedSlug: 'demo', defaultSlug: 'kir2' }),
    ).toBe('demo');
    expect(resolveTenantSlug({ hostname: '127.0.0.1', defaultSlug: 'kir2' })).toBe('kir2');
    expect(resolveTenantSlug({ hostname: '127.0.0.1' })).toBeNull();
    expect(resolveTenantSlug({ hostname: 'localhost', search: '' })).toBeNull();
  });

  it('lets ?estate= win over the remembered slug and the default', () => {
    expect(
      resolveTenantSlug({
        hostname: 'localhost',
        search: '?estate=demo',
        storedSlug: 'kir2',
        defaultSlug: 'kir2',
      }),
    ).toBe('demo');
  });

  it('ignores values that cannot be a slug', () => {
    expect(resolveTenantSlug({ hostname: 'localhost', search: '?estate=Not a slug!' })).toBeNull();
    expect(
      resolveTenantSlug({ hostname: 'localhost', search: '?estate=-x', defaultSlug: 'kir2' }),
    ).toBe('kir2');
  });
});

describe('checkEstateSlug', () => {
  it('accepts DNS-safe slugs', () => {
    for (const slug of ['kir2', 'ab', 'pondok-indah', 'a1-b2', 'x'.repeat(40)]) {
      expect(checkEstateSlug(slug)).toBe('ok');
    }
  });

  it('reports why a slug is refused', () => {
    expect(checkEstateSlug('')).toBe('empty');
    expect(checkEstateSlug('   ')).toBe('empty');
    expect(checkEstateSlug('a')).toBe('length');
    expect(checkEstateSlug('x'.repeat(41))).toBe('length');
    for (const slug of ['Kir2', '-kir', 'kir-', 'ki r', 'ki_r', 'a--b', 'kîr2']) {
      expect(checkEstateSlug(slug)).toBe('invalid');
    }
  });

  it('rejects every reserved word', () => {
    for (const slug of ['www', 'app', 'admin', 'api', 'platform', 'mail', 'static', 'assets', 'auth', 'supabase']) {
      expect(checkEstateSlug(slug)).toBe('reserved');
    }
  });
});

describe('estate links', () => {
  it('builds the estate origin from the platform and tenant hosts, keeping scheme and port', () => {
    expect(estateOrigin('demo', https(BASE), BASE)).toBe('https://demo.satupagar.web.id');
    expect(estateOrigin('demo', https(`kir2.${BASE}`, '8443'), BASE)).toBe(
      'https://demo.satupagar.web.id:8443',
    );
  });

  it('uses <slug>.localhost on dev hosts', () => {
    expect(estateOrigin('kir2', http('localhost', '5173'), BASE)).toBe('http://kir2.localhost:5173');
    expect(estateOrigin('kir2', http('127.0.0.1', '4173'), BASE)).toBe('http://kir2.localhost:4173');
    expect(estateOrigin('kir2', http('demo.localhost', '4173'), BASE)).toBe('http://kir2.localhost:4173');
  });

  it('falls back to the base domain on unknown hosts', () => {
    expect(estateOrigin('kir2', https('preview.pages.dev'), BASE)).toBe('https://kir2.satupagar.web.id');
  });

  it('finds the platform origin from any host', () => {
    expect(platformOrigin(https(`kir2.${BASE}`), BASE)).toBe('https://satupagar.web.id');
    expect(platformOrigin(https(`www.${BASE}`), BASE)).toBe('https://satupagar.web.id');
    expect(platformOrigin(http('kir2.localhost', '4173'), BASE)).toBe('http://localhost:4173');
    expect(platformOrigin(http('127.0.0.1', '4173'), BASE)).toBe('http://127.0.0.1:4173');
  });

  it('sends the user to <protocol>//<slug>.<host base><port><path>', () => {
    expect(estateUrl('demo', https(`kir2.${BASE}`), { baseDomain: BASE, path: '/masuk' })).toBe(
      'https://demo.satupagar.web.id/masuk',
    );
    expect(estateUrl('demo', https(BASE, '8443'), { baseDomain: BASE })).toBe(
      'https://demo.satupagar.web.id:8443/',
    );
    expect(estateUrl('demo', http('kir2.localhost', '4173'), { baseDomain: BASE, path: '/akun' })).toBe(
      'http://demo.localhost:4173/akun',
    );
  });

  it('keeps the origin and adds ?estate= on IP hosts, which cannot carry a subdomain', () => {
    expect(estateUrl('demo', http('127.0.0.1', '4173'), { baseDomain: BASE, path: '/akun' })).toBe(
      'http://127.0.0.1:4173/akun?estate=demo',
    );
  });
});
