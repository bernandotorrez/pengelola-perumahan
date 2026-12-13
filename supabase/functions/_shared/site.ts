// Pure helpers that decide which absolute URL an email link must point to. No Deno globals here so Vitest can
// exercise them; the Edge Functions read the environment and pass it in.
//
// Each estate is served from https://<slug>.<PUBLIC_BASE_DOMAIN> (T5.04). Links to an estate member must open on
// that estate's own subdomain, otherwise the app boots without a tenant. Environments that have not moved to
// subdomains keep working: PUBLIC_SITE_URL (one fixed origin) and the local default are the fallbacks.

export type SiteConfig = {
  /** Value of PUBLIC_BASE_DOMAIN, for example "satupagar.web.id" or "localhost:5173". */
  baseDomain: string | null;
  /** Value of PUBLIC_SITE_URL, the single-origin fallback. */
  siteUrl: string | null;
  /** True when the Supabase gateway is a local development stack. */
  local: boolean;
};

export const LOCAL_SITE_URL = 'http://127.0.0.1:4173';

const SLUG = /^[a-z0-9][a-z0-9-]{0,38}[a-z0-9]$/;
// Hostname labels with an optional port, for example "satupagar.web.id" or "localhost:5173".
const BASE_DOMAIN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:[0-9]{1,5})?$/;

function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim().toLowerCase();
  return trimmed ? trimmed : null;
}

/** Builds the config from environment values; an invalid PUBLIC_BASE_DOMAIN is ignored rather than trusted. */
export function siteConfig(
  get: (name: string) => string | undefined,
  options: { local: boolean },
): SiteConfig {
  const baseDomain = clean(get('PUBLIC_BASE_DOMAIN'));
  return {
    baseDomain: baseDomain && BASE_DOMAIN.test(baseDomain) ? baseDomain : null,
    siteUrl: get('PUBLIC_SITE_URL')?.trim() || null,
    local: options.local,
  };
}

function isLocalDomain(baseDomain: string): boolean {
  return baseDomain === 'localhost' || baseDomain.startsWith('localhost:');
}

/**
 * Origin for an estate, without a trailing slash, or null when no origin can be determined. An invalid slug
 * always returns null so a bad value can never end up in a hostname.
 */
export function siteUrlForEstate(slug: string, config: SiteConfig): string | null {
  if (!SLUG.test(slug) || slug.includes('--')) return null;
  if (config.baseDomain) {
    const scheme = isLocalDomain(config.baseDomain) ? 'http' : 'https';
    return `${scheme}://${slug}.${config.baseDomain}`;
  }
  return fallbackSiteUrl(config);
}

/** Origin for links that do not belong to a single estate. */
export function fallbackSiteUrl(config: SiteConfig): string | null {
  if (config.siteUrl) return config.siteUrl;
  return config.local ? LOCAL_SITE_URL : null;
}

/** Absolute URL of a path on the estate's origin, or null when no origin is known. */
export function estateLink(slug: string, path: string, config: SiteConfig): string | null {
  const origin = siteUrlForEstate(slug, config);
  return origin ? new URL(path, origin).href : null;
}

/** True when the Supabase URL points at a local development stack. */
export function isLocalGateway(supabaseUrl: string): boolean {
  const hostname = new URL(supabaseUrl).hostname;
  return hostname === 'kong' || hostname === '127.0.0.1' || hostname.startsWith('supabase_kong_');
}
