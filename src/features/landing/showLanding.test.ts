import { describe, expect, it } from 'vitest';
import { resolveTenantSlug } from '@/lib/tenant';
import { shouldShowLanding } from './showLanding';

const slugFor = (hostname: string, search = '') =>
  resolveTenantSlug({ hostname, search, baseDomain: 'satupagar.web.id' });

describe('shouldShowLanding', () => {
  it('shows the landing page at "/" on the apex, www and app hosts', () => {
    for (const hostname of ['satupagar.web.id', 'www.satupagar.web.id', 'app.satupagar.web.id']) {
      expect(shouldShowLanding({ hasSession: false, pathname: '/', tenantSlug: slugFor(hostname) })).toBe(true);
    }
  });

  it('shows it on a host that names no estate, such as localhost without ?estate=', () => {
    expect(shouldShowLanding({ hasSession: false, pathname: '/', tenantSlug: slugFor('localhost') })).toBe(true);
  });

  it('keeps the app on an estate subdomain, and on localhost with ?estate=', () => {
    expect(shouldShowLanding({ hasSession: false, pathname: '/', tenantSlug: slugFor('kir2.satupagar.web.id') })).toBe(false);
    expect(shouldShowLanding({ hasSession: false, pathname: '/', tenantSlug: slugFor('localhost', '?estate=kir2') })).toBe(false);
  });

  it('leaves signed-in users and other paths alone', () => {
    expect(shouldShowLanding({ hasSession: true, pathname: '/', tenantSlug: null })).toBe(false);
    expect(shouldShowLanding({ hasSession: false, pathname: '/tagihan', tenantSlug: null })).toBe(false);
  });
});
