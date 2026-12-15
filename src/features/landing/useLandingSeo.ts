import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { APP_NAME } from '@/lib/brand';
import { configuredBaseDomain } from '@/lib/tenant';
import { buildLandingSeo, renderLandingTags, type LandingSeo } from './seo';
import { FAQ_KEYS } from './content';

/** Metadata for the landing page, from the same i18n copy the page shows. */
export function useLandingSeoData(): LandingSeo {
  const { t } = useTranslation();
  return useMemo(
    () =>
      buildLandingSeo(
        {
          appName: APP_NAME,
          title: t('landing.seo.title'),
          description: t('landing.seo.description'),
          imageAlt: t('landing.seo.imageAlt'),
          faq: FAQ_KEYS.map((key) => ({
            question: t(`landing.faq.items.${key}.q`),
            answer: t(`landing.faq.items.${key}.a`),
          })),
        },
        {
          origin: `https://${configuredBaseDomain()}`,
          indexable: import.meta.env.VITE_APP_ENV !== 'staging',
        },
      ),
    [t],
  );
}

const MANAGED = 'meta[name="description"], meta[name="robots"], meta[property^="og:"], meta[name^="twitter:"], link[rel="canonical"]';

/**
 * Puts the landing page's metadata into <head> while the page is open and restores the app-wide tags after.
 * The built index.html already carries the same tags for crawlers without JavaScript.
 */
export function useLandingSeo(seo: LandingSeo): void {
  useEffect(() => {
    const head = document.head;
    const previousTitle = document.title;
    const replaced = Array.from(head.querySelectorAll(MANAGED));
    replaced.forEach((node) => node.remove());

    const template = document.createElement('template');
    template.innerHTML = renderLandingTags(seo).join('\n');
    const added = Array.from(template.content.children);
    added.forEach((node) => head.appendChild(node));
    document.title = seo.title;

    return () => {
      added.forEach((node) => node.remove());
      replaced.forEach((node) => head.appendChild(node));
      document.title = previousTitle;
    };
  }, [seo]);
}
