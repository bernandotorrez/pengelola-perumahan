import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from '@/components/icons';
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
    <section id="kontak" className="bg-primary-900">
      <div className={`${container} flex flex-col items-center gap-[22px] py-[88px] text-center`}>
        <h2 className="m-0 max-w-[760px] text-[clamp(2rem,4.2vw,3.25rem)] leading-[1.08] font-extrabold tracking-[-0.03em] text-white">
          {t('landing.cta.title')}
        </h2>
        <p className="m-0 max-w-[600px] text-lg text-primary-100">{t('landing.cta.body')}</p>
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
      </div>
    </section>
  );
}

export function LandingFooter() {
  const { t } = useTranslation();
  const link = `rounded-sm text-primary-100 underline ${focusDark}`;
  return (
    <footer className="border-t border-primary-800 bg-primary-900 text-neutral-300">
      <div className={`${container} flex flex-wrap justify-between gap-4 pt-7 pb-9 text-[15px]`}>
        <span>
          <b className="text-white">SatuPagar</b> · Satu pagar, satu kebersamaan.
        </span>
        <span className="flex flex-wrap gap-x-6 gap-y-2">
          <Link to="/kebijakan-privasi" className={link}>
            {t('landing.footer.privacy')}
          </Link>
          <Link to="/syarat-penggunaan" className={link}>
            {t('landing.footer.terms')}
          </Link>
          <span>{t('landing.footer.copyright')}</span>
        </span>
      </div>
    </footer>
  );
}
