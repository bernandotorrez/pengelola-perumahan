// Search and social metadata for the landing page ("/" on the platform host). Pure on purpose: the same builder
// feeds the browser (useLandingSeo) and the build step that writes the tags into dist/index.html (vite.config.ts),
// so crawlers that do not run JavaScript, such as link previews, still read the right tags.
import { HIGHEST_PRICE, PRICE_TIERS, STARTING_PRICE } from './pricing';

export const DEFAULT_SITE_ORIGIN = 'https://satupagar.web.id';
export const LANDING_PATH = '/';
export const OG_IMAGE_PATH = '/og-image.png';
export const LOGO_PATH = '/icons/icon-512.png';

export interface LandingSeoCopy {
  appName: string;
  title: string;
  description: string;
  imageAlt: string;
  faq: readonly { question: string; answer: string }[];
}

export interface LandingSeo {
  title: string;
  description: string;
  canonical: string;
  robots: string;
  image: string;
  imageAlt: string;
  appName: string;
  origin: string;
  jsonLd: readonly object[];
}

export function buildLandingSeo(
  copy: LandingSeoCopy,
  options: { origin?: string; indexable?: boolean } = {},
): LandingSeo {
  const origin = (options.origin ?? DEFAULT_SITE_ORIGIN).replace(/\/+$/, '');
  const canonical = `${origin}${LANDING_PATH}`;
  const image = `${origin}${OG_IMAGE_PATH}`;
  const indexable = options.indexable ?? true;

  const app = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    '@id': `${canonical}#app`,
    name: copy.appName,
    url: canonical,
    description: copy.description,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    inLanguage: 'id',
    image,
    offers: {
      '@type': 'AggregateOffer',
      priceCurrency: 'IDR',
      lowPrice: String(STARTING_PRICE),
      highPrice: String(HIGHEST_PRICE),
      offerCount: PRICE_TIERS.length,
      availability: 'https://schema.org/InStock',
      url: `${canonical}#harga`,
      offers: PRICE_TIERS.map((tier) => ({
        '@type': 'Offer',
        price: String(tier.price),
        priceCurrency: 'IDR',
        description: `Sampai ${tier.maxHomes} rumah per bulan, semua fitur`,
        priceSpecification: {
          '@type': 'UnitPriceSpecification',
          price: String(tier.price),
          priceCurrency: 'IDR',
          billingDuration: 1,
          unitCode: 'MON',
        },
      })),
    },
  };

  const organization = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${origin}/#organization`,
    name: copy.appName,
    url: origin,
    logo: `${origin}${LOGO_PATH}`,
  };

  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: copy.faq.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };

  return {
    title: copy.title,
    description: copy.description,
    canonical,
    robots: indexable ? 'index, follow, max-image-preview:large' : 'noindex, nofollow',
    image,
    imageAlt: copy.imageAlt,
    appName: copy.appName,
    origin,
    jsonLd: [app, organization, faq],
  };
}

const escapeAttr = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** JSON for a `<script type="application/ld+json">`: `<` is escaped so the data can never close the tag. */
export function jsonLdText(data: object): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

const meta = (attr: 'name' | 'property', key: string, value: string) =>
  `<meta ${attr}="${key}" content="${escapeAttr(value)}" />`;

/** Every tag except `<title>`, one per line. */
export function renderLandingTags(seo: LandingSeo): string[] {
  return [
    meta('name', 'description', seo.description),
    meta('name', 'robots', seo.robots),
    `<link rel="canonical" href="${escapeAttr(seo.canonical)}" />`,
    meta('property', 'og:type', 'website'),
    meta('property', 'og:site_name', seo.appName),
    meta('property', 'og:locale', 'id_ID'),
    meta('property', 'og:url', seo.canonical),
    meta('property', 'og:title', seo.title),
    meta('property', 'og:description', seo.description),
    meta('property', 'og:image', seo.image),
    meta('property', 'og:image:width', '1200'),
    meta('property', 'og:image:height', '630'),
    meta('property', 'og:image:alt', seo.imageAlt),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', seo.title),
    meta('name', 'twitter:description', seo.description),
    meta('name', 'twitter:image', seo.image),
    ...seo.jsonLd.map((data) => `<script type="application/ld+json">${jsonLdText(data)}</script>`),
  ];
}

/** Puts the landing page's tags into the shared index.html (replacing its generic title, description, og and twitter tags). */
export function injectLandingHead(html: string, seo: LandingSeo): string {
  if (!html.includes('</head>')) throw new Error('index.html has no </head>');
  const stripped = html
    .replace(/\s*<title>[\s\S]*?<\/title>/i, '')
    .replace(/\s*<meta\s+name="description"[^>]*>/gi, '')
    .replace(/\s*<meta\s+property="og:[^"]*"[^>]*>/gi, '')
    .replace(/\s*<meta\s+name="twitter:[^"]*"[^>]*>/gi, '');
  const block = [`<title>${escapeAttr(seo.title)}</title>`, ...renderLandingTags(seo)]
    .map((line) => `    ${line}`)
    .join('\n');
  return stripped.replace('</head>', `${block}\n  </head>`);
}
