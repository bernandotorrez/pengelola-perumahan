import { describe, expect, it } from 'vitest';
import {
  estateLink,
  fallbackSiteUrl,
  isLocalGateway,
  LOCAL_SITE_URL,
  siteConfig,
  siteUrlForEstate,
} from './site.ts';

const env = (values: Record<string, string>) => (name: string) => values[name];

describe('siteConfig', () => {
  it('reads and normalises PUBLIC_BASE_DOMAIN and PUBLIC_SITE_URL', () => {
    const config = siteConfig(
      env({ PUBLIC_BASE_DOMAIN: ' SatuPagar.Web.ID ', PUBLIC_SITE_URL: 'https://staging.example.com' }),
      { local: false },
    );
    expect(config).toEqual({
      baseDomain: 'satupagar.web.id',
      siteUrl: 'https://staging.example.com',
      local: false,
    });
  });

  it('ignores a malformed base domain instead of trusting it', () => {
    for (const value of ['https://satupagar.web.id', 'a.b/c', 'sat upagar.id', '-x.id', '', '   ']) {
      expect(siteConfig(env({ PUBLIC_BASE_DOMAIN: value }), { local: false }).baseDomain).toBeNull();
    }
  });

  it('treats unset variables as null', () => {
    expect(siteConfig(env({}), { local: true })).toEqual({ baseDomain: null, siteUrl: null, local: true });
  });
});

describe('siteUrlForEstate', () => {
  const hosted = siteConfig(env({ PUBLIC_BASE_DOMAIN: 'satupagar.web.id' }), { local: false });

  it('builds an https subdomain URL for a hosted base domain', () => {
    expect(siteUrlForEstate('kir2', hosted)).toBe('https://kir2.satupagar.web.id');
    expect(siteUrlForEstate('perumahan-indah-2', hosted)).toBe('https://perumahan-indah-2.satupagar.web.id');
  });

  it('uses http for a localhost base domain, keeping the port', () => {
    const local = siteConfig(env({ PUBLIC_BASE_DOMAIN: 'localhost:5173' }), { local: true });
    expect(siteUrlForEstate('demo', local)).toBe('http://demo.localhost:5173');
  });

  it('prefers the base domain over PUBLIC_SITE_URL', () => {
    const both = siteConfig(
      env({ PUBLIC_BASE_DOMAIN: 'satupagar.web.id', PUBLIC_SITE_URL: 'https://old.example.com' }),
      { local: false },
    );
    expect(siteUrlForEstate('kir2', both)).toBe('https://kir2.satupagar.web.id');
  });

  it('falls back to PUBLIC_SITE_URL, then the local default, then null', () => {
    const fixed = siteConfig(env({ PUBLIC_SITE_URL: 'https://staging.example.com' }), { local: false });
    expect(siteUrlForEstate('kir2', fixed)).toBe('https://staging.example.com');
    expect(siteUrlForEstate('kir2', siteConfig(env({}), { local: true }))).toBe(LOCAL_SITE_URL);
    expect(siteUrlForEstate('kir2', siteConfig(env({}), { local: false }))).toBeNull();
  });

  it('rejects slugs that are not valid DNS labels', () => {
    for (const slug of ['', 'a', 'KIR2', 'kir_2', '-kir2', 'kir2-', 'ki--r2', 'kir2.evil.com', 'kir2/x', 'x'.repeat(41)]) {
      expect(siteUrlForEstate(slug, hosted)).toBeNull();
    }
  });
});

describe('estateLink and fallbackSiteUrl', () => {
  const hosted = siteConfig(env({ PUBLIC_BASE_DOMAIN: 'satupagar.web.id' }), { local: false });

  it('joins a path onto the estate origin', () => {
    expect(estateLink('kir2', '/atur-sandi', hosted)).toBe('https://kir2.satupagar.web.id/atur-sandi');
  });

  it('returns null for an invalid slug or when no origin is configured', () => {
    expect(estateLink('Bad Slug', '/atur-sandi', hosted)).toBeNull();
    expect(estateLink('kir2', '/atur-sandi', siteConfig(env({}), { local: false }))).toBeNull();
  });

  it('exposes the single-origin fallback for links outside an estate', () => {
    expect(fallbackSiteUrl(hosted)).toBeNull();
    expect(fallbackSiteUrl(siteConfig(env({ PUBLIC_SITE_URL: 'https://x.example.com' }), { local: false }))).toBe(
      'https://x.example.com',
    );
  });
});

describe('isLocalGateway', () => {
  it('recognises the local Supabase stack hosts only', () => {
    expect(isLocalGateway('http://127.0.0.1:54321')).toBe(true);
    expect(isLocalGateway('http://kong:8000')).toBe(true);
    expect(isLocalGateway('http://supabase_kong_aplikasi_kelola_perumahan:8000')).toBe(true);
    expect(isLocalGateway('https://abcd.supabase.co')).toBe(false);
  });
});
