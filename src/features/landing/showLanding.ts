/**
 * The platform host (satupagar.web.id) is the marketing site; an estate lives on `<slug>.satupagar.web.id`.
 * So a visitor with no session who opens "/" and whose host names no estate gets the landing page, in place:
 * the address stays "/" and nothing redirects. Estate hosts keep the app and its sign-in redirect.
 */
export function shouldShowLanding(options: {
  hasSession: boolean;
  pathname: string;
  /** The estate named by the host (or `?estate=` on a dev host); null on the platform host. */
  tenantSlug: string | null;
}): boolean {
  return !options.hasSession && options.pathname === '/' && options.tenantSlug === null;
}
