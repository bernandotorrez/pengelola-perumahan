const LANDING_ONLY =
  'link[rel="canonical"], meta[property="og:url"], script[type="application/ld+json"]';

/**
 * The built shell carries the landing page's tags (see vite.config.ts), but an estate subdomain serves the same
 * shell. Called at start-up on those hosts: drops the landing-only tags and keeps the estate out of search.
 */
export function neutralizeLandingHead(doc: Document): void {
  doc.head.querySelectorAll(LANDING_ONLY).forEach((node) => node.remove());
  doc.head.querySelector('meta[name="robots"]')?.setAttribute('content', 'noindex, nofollow');
}
