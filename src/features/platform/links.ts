import { configuredBaseDomain, currentLocationParts, estateOrigin } from '@/lib/tenant';

/** Where an estate is served, as seen from the host the console is opened on (e.g. `https://kir2.satupagar.web.id`). */
export function estateHomeUrl(slug: string): string {
  return estateOrigin(slug, currentLocationParts(), configuredBaseDomain());
}
