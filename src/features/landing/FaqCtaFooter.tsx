import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from '@/components/icons';
import { LogoMark } from '@/components/brand/Logo';
import { APP_NAME, APP_TAGLINE } from '@/lib/brand';
import { Confetti, Wave } from './decor';
import { HeroIllustration } from './HeroIllustration';
import { FAQ_KEYS } from './content';
import { btnAccentOnDark, btnGhostOnDark, container, focusDark, focusLight, h2 } from './styles';

export function FaqSection() {
  const { t } = useTranslation();
  return (
    <section id="tanya" className="border-t border-neutral-100 bg-white">
      <div className="mx-auto flex w-full max-w-[860px] flex-col gap-8 px-6 py-20">
        <h2 className={h2}>{t('landing.faq.title')}</h2>
        <div className="border-t border-neutral-200">
          {FAQ_KEYS.map((key, i) => (
            <details key={key} name="landing-faq" open={i === 0} className="group border-b border-neutral-200">
              <summary
                className={`flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 rounded-md py-[22px] text-left text-[19px] font-bold marker:hidden [&::-webkit-details-marker]:hidden ${focusLight}`}
              >
                {t(`landing.faq.items.${key}.q`)}
                <ChevronDown className="flex-none text-[22px] text-primary-700 transition-transform group-open:rotate-180" />
              </summary>
              <p className="m-0 mb-[22px] max-w-[720px] text-[17px] text-neutral-600">
                {t(`landing.faq.items.${key}.a`)}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function CtaSection({ demoHref }: { demoHref: string | null }) {
  const { t } = useTranslation();
  return (
    <section id="kontak" className="relative bg-primary-700">
      <Wave fill="#ffffff" flip />
      <Confetti />
      <div className={`${container} relative flex flex-col items-center gap-[22px] pt-28 pb-16 text-center sm:pt-32`}>
        <h2 className="m-0 max-w-[760px] text-[clamp(2rem,4.2vw,3.25rem)] leading-[1.08] font-extrabold tracking-[-0.03em] text-white">
          {t('landing.cta.title')}
        </h2>
        <p className="m-0 max-w-[600px] text-lg text-primary-50">{t('landing.cta.body')}</p>
        <div className="mt-2 flex flex-wrap justify-center gap-3">
          {demoHref ? (
            <a href={demoHref} className={btnAccentOnDark}>
              {t('landing.cta.demo')}
            </a>
          ) : null}
          <a href="#harga" className={btnGhostOnDark}>
            {t('landing.cta.priceAgain')}
          </a>
        </div>
        <div className="mt-6 w-full max-w-[420px]">
          <HeroIllustration compact />
        </div>
      </div>
    </section>
  );
}

export function LandingFooter() {
  const { t } = useTranslation();
  const link = `rounded-sm text-primary-100 no-underline hover:text-white hover:underline ${focusDark}`;
  const heading = 'm-0 mb-3 text-sm font-extrabold tracking-[0.08em] text-white uppercase';
  return (
    <footer className="bg-primary-900 text-primary-100">
      <div className={`${container} flex flex-col gap-10 pt-14 pb-9`}>
        <div className="flex flex-wrap gap-x-16 gap-y-10">
          <div className="flex min-w-0 flex-[2_1_280px] flex-col gap-3">
            <span className="inline-flex items-center gap-2.5 text-[22px] font-extrabold tracking-tight text-white">
              <LogoMark className="size-[34px]" />
              {APP_NAME}
            </span>
            <p className="m-0 max-w-[320px] text-[15px] text-primary-100">{APP_TAGLINE}</p>
          </div>
          <nav aria-label={t('landing.footer.product')} className="min-w-0 flex-[1_1_160px]">
            <h2 className={heading}>{t('landing.footer.product')}</h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[15px]">
              {(
                [
                  ['#tampilan', 'devices'],
                  ['#cara', 'how'],
                  ['#fitur', 'features'],
                  ['#harga', 'price'],
                  ['#tanya', 'faq'],
                ] as const
              ).map(([href, key]) => (
                <li key={href}>
                  <a href={href} className={link}>
                    {t(`landing.nav.${key}`)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label={t('landing.footer.legal')} className="min-w-0 flex-[1_1_160px]">
            <h2 className={heading}>{t('landing.footer.legal')}</h2>
            <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[15px]">
              <li>
                <Link to="/kebijakan-privasi" className={link}>
                  {t('landing.footer.privacy')}
                </Link>
              </li>
              <li>
                <Link to="/syarat-penggunaan" className={link}>
                  {t('landing.footer.terms')}
                </Link>
              </li>
            </ul>
          </nav>
        </div>
        <p className="m-0 border-t border-primary-800 pt-6 text-sm text-primary-200">{t('landing.footer.copyright')}</p>
      </div>
    </footer>
  );
}
