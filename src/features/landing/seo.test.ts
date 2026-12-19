import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import id from '@/locales/id.json';
import { FAQ_KEYS } from './content';
import { HIGHEST_PRICE, PRICE_TIERS, STARTING_PRICE } from './pricing';
import {
  buildLandingSeo,
  injectLandingHead,
  jsonLdText,
  renderLandingTags,
} from './seo';
import { neutralizeLandingHead } from './neutralizeHead';

const copy = {
  appName: 'SatuPagar',
  title: id.landing.seo.title,
  description: id.landing.seo.description,
  imageAlt: id.landing.seo.imageAlt,
  faq: FAQ_KEYS.map((key) => ({
    question: id.landing.faq.items[key].q,
    answer: id.landing.faq.items[key].a,
  })),
};

describe('buildLandingSeo', () => {
  const seo = buildLandingSeo(copy);

  it('keeps the title and description inside what search results show', () => {
    expect(seo.title.length).toBeLessThanOrEqual(60);
    expect(seo.description.length).toBeGreaterThanOrEqual(110);
    expect(seo.description.length).toBeLessThanOrEqual(160);
  });

  it('uses absolute canonical and image URLs on the platform domain', () => {
    expect(seo.canonical).toBe('https://satupagar.web.id/');
    expect(seo.image).toBe('https://satupagar.web.id/og-image.png');
  });

  it('describes the tiered offer in IDR with the same prices the page shows', () => {
    const app = seo.jsonLd[0] as {
      offers: { lowPrice: string; highPrice: string; priceCurrency: string; offerCount: number; offers: { price: string }[] };
    };
    expect(app.offers.lowPrice).toBe(String(STARTING_PRICE));
    expect(app.offers.highPrice).toBe(String(HIGHEST_PRICE));
    expect(app.offers.priceCurrency).toBe('IDR');
    expect(app.offers.offers.map((o) => o.price)).toEqual(PRICE_TIERS.map((t) => String(t.price)));
    expect(seo.description).toContain('Rp100.000');
  });

  it('turns every FAQ entry into a question and answer', () => {
    const faq = seo.jsonLd.find((d) => (d as { '@type': string })['@type'] === 'FAQPage') as {
      mainEntity: { name: string }[];
    };
    expect(faq.mainEntity).toHaveLength(FAQ_KEYS.length);
    expect(faq.mainEntity[0]?.name).toBe(id.landing.faq.items.price.q);
  });

  it('can be marked noindex for staging', () => {
    expect(buildLandingSeo(copy, { indexable: false }).robots).toBe('noindex, nofollow');
    expect(seo.robots).toContain('index');
  });

  it('follows a custom origin', () => {
    expect(buildLandingSeo(copy, { origin: 'https://example.test/' }).canonical).toBe('https://example.test/');
  });
});

describe('rendering', () => {
  it('never lets JSON-LD close its own script tag', () => {
    expect(jsonLdText({ a: '</script><b>' })).not.toContain('<');
  });

  it('escapes attribute values', () => {
    const tags = renderLandingTags(buildLandingSeo({ ...copy, description: 'a "quoted" <b>' })).join('\n');
    expect(tags).toContain('content="a &quot;quoted&quot; &lt;b&gt;"');
  });

  it('replaces the shared shell tags instead of duplicating them', () => {
    const shell = readFileSync(resolve(import.meta.dirname, '../../../index.html'), 'utf8');
    const html = injectLandingHead(shell, buildLandingSeo(copy));
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain(`<title>${copy.title.replace(/&/g, '&amp;')}</title>`);
    expect(html.match(/name="description"/g)).toHaveLength(1);
    expect(html.match(/property="og:title"/g)).toHaveLength(1);
    expect(html.match(/property="og:image"/g)).toHaveLength(1);
    expect(html.match(/name="twitter:card"/g)).toHaveLength(1);
    expect(html.match(/name="twitter:image"/g)).toHaveLength(1);
    expect(html.match(/property="og:locale"/g)).toHaveLength(1);
    expect(html.match(/rel="canonical"/g)).toHaveLength(1);
    expect(html.match(/application\/ld\+json/g)).toHaveLength(3);
    expect(html).toContain('<div id="root"></div>');
  });

  it('refuses a document without a head', () => {
    expect(() => injectLandingHead('<html></html>', buildLandingSeo(copy))).toThrow();
  });
});

describe('neutralizeLandingHead', () => {
  it('drops the landing-only tags and marks the page noindex on an estate host', () => {
    const shell = readFileSync(resolve(import.meta.dirname, '../../../index.html'), 'utf8');
    const html = injectLandingHead(shell, buildLandingSeo(copy));
    const doc = new DOMParser().parseFromString(html, 'text/html');

    neutralizeLandingHead(doc);

    expect(doc.head.querySelector('link[rel="canonical"]')).toBeNull();
    expect(doc.head.querySelector('meta[property="og:url"]')).toBeNull();
    expect(doc.head.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(0);
    expect(doc.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow');
  });
});

describe('public crawler files', () => {
  const read = (name: string) => readFileSync(resolve(import.meta.dirname, '../../../public', name), 'utf8');

  it('opens only the landing page and what it needs to render', () => {
    const robots = read('robots.txt');
    expect(robots).toMatch(/^Allow: \/\$$/m);
    expect(robots).toMatch(/^Allow: \/assets\/$/m);
    expect(robots).toMatch(/^Disallow: \/$/m);
    expect(robots).toContain('Sitemap: https://satupagar.web.id/sitemap.xml');
  });

  it('lists the landing page in the sitemap', () => {
    expect(read('sitemap.xml')).toContain('<loc>https://satupagar.web.id/</loc>');
  });
});
