// Tenant (housing estate) resolution from the host name (T5.04, D41).
//
// One deployment serves every estate: `<slug>.<base domain>` is the estate, the apex / `www` / `app` host is the
// platform console. The subdomain is only an address, never a security boundary (RLS on estate_id is).
// Everything in the first half of this file is pure so it can be unit tested for every host shape; the
// "runtime" helpers at the bottom read window.location / import.meta.env.

export const DEFAULT_BASE_DOMAIN = 'satupagar.web.id';

/** Subdomains that belong to the platform itself. */
export const PLATFORM_HOST_LABELS: readonly string[] = ['www', 'app'];

/** Mirrors private.reserved_estate_slugs() in the database (estates_slug_not_reserved). */
export const RESERVED_ESTATE_SLUGS: readonly string[] = [
  'www',
  'app',
  'admin',
  'api',
  'platform',
  'mail',
  'static',
  'assets',
  'auth',
  'supabase',
];

export const ESTATE_SLUG_MIN = 2;
export const ESTATE_SLUG_MAX = 40;

/** Same DNS-label rule as platform_create_estate / get_estate_public. */
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,38}[a-z0-9]$/;
const IPV4_PATTERN = /^\d{1,3}(?:\.\d{1,3}){3}$/;

export type SlugCheck = 'ok' | 'empty' | 'length' | 'invalid' | 'reserved';

/** Validation used by the "create estate" form; the database repeats every one of these checks. */
export function checkEstateSlug(raw: string): SlugCheck {
  const slug = raw.trim();
  if (slug.length === 0) return 'empty';
  if (slug.length < ESTATE_SLUG_MIN || slug.length > ESTATE_SLUG_MAX) return 'length';
  if (!SLUG_PATTERN.test(slug) || slug.includes('--')) return 'invalid';
  if (RESERVED_ESTATE_SLUGS.includes(slug)) return 'reserved';
  return 'ok';
}

/** A string that can be an estate slug in a host name or `?estate=` (reserved words are still "valid" shapes). */
export function isSlugShape(value: string): boolean {
  return SLUG_PATTERN.test(value) && !value.includes('--');
}

export type HostKind =
  /** Apex, `www`, `app` of the base domain: no tenant, hosts the platform console. */
  | 'platform'
  /** `<slug>.<base>` or `<slug>.localhost`. */
  | 'tenant'
  /** `localhost` and IP addresses: tenant only through `?estate=` or the build default. */
  | 'local'
  /** Anything else (preview deployments, multi-level names): no tenant. */
  | 'other';

export interface HostInfo {
  kind: HostKind;
  /** Slug taken from the subdomain; only set for `tenant`. */
  slug: string | null;
  /** The domain the subdomains hang off: the base domain, or `localhost` for dev hosts. */
  root: string;
  /** `<slug>.localhost` style host (dev / e2e) rather than the real base domain. */
  dev: boolean;
}

/** Accepts `satupagar.web.id`, tolerating a scheme, port or path pasted into the env var. */
export function normalizeBaseDomain(raw: string | null | undefined): string {
  const cleaned = (raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/[:/].*$/, '')
    .replace(/\.$/, '');
  return cleaned.length > 0 ? cleaned : DEFAULT_BASE_DOMAIN;
}

function isIpHost(host: string): boolean {
  return IPV4_PATTERN.test(host) || host.includes(':') || host.startsWith('[');
}

export function classifyHost(hostname: string, baseDomain?: string | null): HostInfo {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '');
  const base = normalizeBaseDomain(baseDomain);

  if (host === base || PLATFORM_HOST_LABELS.some((label) => host === `${label}.${base}`)) {
    return { kind: 'platform', slug: null, root: base, dev: false };
  }

  if (host.endsWith(`.${base}`)) {
    const label = host.slice(0, host.length - base.length - 1);
    return isSlugShape(label)
      ? { kind: 'tenant', slug: label, root: base, dev: false }
      : { kind: 'other', slug: null, root: base, dev: false };
  }

  if (host === 'localhost' || isIpHost(host)) {
    return { kind: 'local', slug: null, root: host, dev: true };
  }

  if (host.endsWith('.localhost')) {
    const label = host.slice(0, host.length - '.localhost'.length);
    return isSlugShape(label)
      ? { kind: 'tenant', slug: label, root: 'localhost', dev: true }
      : { kind: 'other', slug: null, root: 'localhost', dev: true };
  }

  return { kind: 'other', slug: null, root: base, dev: false };
}

export interface ResolveTenantInput {
  hostname: string;
  /** `location.search`, with or without the leading `?`. */
  search?: string;
  baseDomain?: string | null;
  /** `VITE_DEFAULT_ESTATE_SLUG`: used on localhost / IP hosts when no `?estate=` is given. */
  defaultSlug?: string | null;
  /** Slug remembered from an earlier `?estate=` in this tab (client-side navigation drops the query). */
  storedSlug?: string | null;
}

function slugOrNull(value: string | null | undefined): string | null {
  const slug = (value ?? '').trim().toLowerCase();
  return slug && isSlugShape(slug) ? slug : null;
}

/** The estate slug for this host, or null for the platform host / unknown hosts. */
export function resolveTenantSlug(input: ResolveTenantInput): string | null {
  const info = classifyHost(input.hostname, input.baseDomain);
  if (info.kind === 'tenant') return info.slug;
  if (info.kind !== 'local') return null;

  const query = new URLSearchParams(input.search ?? '').get('estate');
  return slugOrNull(query) ?? slugOrNull(input.storedSlug) ?? slugOrNull(input.defaultSlug);
}

export interface LocationParts {
  /** `location.protocol`, e.g. `https:`. */
  protocol: string;
  hostname: string;
  /** `location.port`, empty for the default port. */
  port: string;
}

const portSuffix = (loc: LocationParts) => (loc.port ? `:${loc.port}` : '');
const withProtocol = (loc: LocationParts) => (loc.protocol.endsWith(':') ? loc.protocol : `${loc.protocol}:`);

/**
 * Origin where an estate is served, as seen from the current host. Used for links shown in the platform console
 * and in invitation hints. Dev hosts use `<slug>.localhost` (browsers resolve it to loopback).
 */
export function estateOrigin(slug: string, loc: LocationParts, baseDomain?: string | null): string {
  const info = classifyHost(loc.hostname, baseDomain);
  if (info.kind === 'platform' || (info.kind === 'tenant' && !info.dev)) {
    return `${withProtocol(loc)}//${slug}.${info.root}${portSuffix(loc)}`;
  }
  if (info.dev) return `${withProtocol(loc)}//${slug}.localhost${portSuffix(loc)}`;
  return `https://${slug}.${normalizeBaseDomain(baseDomain)}`;
}

/** Origin of the platform (apex) host, as seen from the current host. */
export function platformOrigin(loc: LocationParts, baseDomain?: string | null): string {
  const info = classifyHost(loc.hostname, baseDomain);
  if (info.kind === 'platform' || (info.kind === 'tenant' && !info.dev)) {
    return `${withProtocol(loc)}//${info.root}${portSuffix(loc)}`;
  }
  if (info.kind === 'tenant') return `${withProtocol(loc)}//localhost${portSuffix(loc)}`;
  if (info.kind === 'local') return `${withProtocol(loc)}//${loc.hostname}${portSuffix(loc)}`;
  return `https://${normalizeBaseDomain(baseDomain)}`;
}

/**
 * Where to send someone to reach their own estate: `<protocol>//<slug>.<host base><port><path>`. Sessions live per
 * origin, so they sign in again there. IP hosts cannot carry a subdomain and keep the origin with `?estate=`.
 */
export function estateUrl(
  slug: string,
  loc: LocationParts,
  options: { baseDomain?: string | null; path?: string } = {},
): string {
  const path = options.path && options.path.startsWith('/') ? options.path : '/';
  const info = classifyHost(loc.hostname, options.baseDomain);
  if (info.kind === 'local' && isIpHost(info.root)) {
    const url = new URL(path, `${withProtocol(loc)}//${loc.hostname}${portSuffix(loc)}`);
    url.searchParams.set('estate', slug);
    return url.toString();
  }
  return `${estateOrigin(slug, loc, options.baseDomain)}${path}`;
}

// ---- Runtime helpers (browser + Vite env) -------------------------------------------------------------

const STORAGE_KEY = 'sp.estate';

export function configuredBaseDomain(): string {
  return normalizeBaseDomain(import.meta.env.VITE_BASE_DOMAIN);
}

export function currentLocationParts(): LocationParts {
  const { protocol, hostname, port } = window.location;
  return { protocol, hostname, port };
}

function readStored(): string | null {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStored(slug: string): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, slug);
  } catch {
    /* storage can be unavailable in private mode */
  }
}

/**
 * The tenant of the page that is open now. An explicit `?estate=` on a dev host is remembered for the tab so
 * client-side navigation (which drops the query string) and reloads stay on the same estate.
 */
export function currentTenantSlug(): string | null {
  const { hostname, search } = window.location;
  const baseDomain = configuredBaseDomain();
  const slug = resolveTenantSlug({
    hostname,
    search,
    baseDomain,
    storedSlug: readStored(),
    defaultSlug: import.meta.env.VITE_DEFAULT_ESTATE_SLUG,
  });
  const queried = slugOrNull(new URLSearchParams(search).get('estate'));
  if (slug && queried === slug && classifyHost(hostname, baseDomain).kind === 'local') {
    writeStored(slug);
  }
  return slug;
}
