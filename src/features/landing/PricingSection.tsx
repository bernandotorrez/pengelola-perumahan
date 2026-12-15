import { useTranslation } from 'react-i18next';
import { Check } from '@/components/icons';
import { formatRupiah } from '@/lib/format';
import { PRICE_PER_HOME, PRICE_PER_MONTH, REFERENCE_HOMES } from './content';
import { btnAccentOnDark, container, h2, lead } from './styles';

export function PricingSection({ demoHref }: { demoHref: string | null }) {
  const { t } = useTranslation();
  const included = t('landing.pricing.included', { returnObjects: true }) as string[];

  return (
    <section id="harga" className={`${container} flex flex-col gap-10 pt-[88px] pb-24`}>
      <div className="flex max-w-[760px] flex-col gap-3">
        <span className="text-[15px] font-extrabold tracking-[0.08em] text-accent-700 uppercase">
          {t('landing.pricing.eyebrow')}
        </span>
        <h2 className={`${h2} text-[clamp(2rem,4vw,3.25rem)] leading-[1.08] tracking-[-0.03em]`}>
          {t('landing.pricing.title')}
        </h2>
        <p className={lead}>{t('landing.pricing.body')}</p>
      </div>

      <div className="flex flex-wrap overflow-hidden rounded-[32px] border-2 border-primary-900 bg-white">
        <div className="flex min-w-0 flex-[1_1_380px] flex-col justify-center gap-5 bg-primary-900 px-10 py-12 text-[#ecf2ef]">
          <span className="self-start rounded-full bg-primary-800 px-3.5 py-1.5 text-sm font-bold text-primary-200">
            {t('landing.pricing.badge')}
          </span>
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="num text-[clamp(2.75rem,6.4vw,4.5rem)] leading-[1.05] font-extrabold tracking-[-0.035em] text-white">
              {formatRupiah(PRICE_PER_MONTH)}
            </span>
            <span className="text-[22px] text-primary-100">{t('landing.pricing.perMonth')}</span>
          </div>
          <p className="m-0 text-base text-primary-100">
            {t('landing.pricing.note', {
              homes: REFERENCE_HOMES,
              perHome: formatRupiah(PRICE_PER_HOME),
            })}
          </p>
          {demoHref ? (
            <a href={demoHref} className={`${btnAccentOnDark} mt-2 text-lg`}>
              {t('landing.pricing.cta')}
            </a>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-[1.3_1_420px] flex-col justify-center gap-5 px-10 py-11">
          <h3 className="m-0 text-lg font-extrabold text-primary-900">{t('landing.pricing.includedTitle')}</h3>
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-x-6 gap-y-3.5 p-0">
            {included.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-base">
                <Check className="mt-0.5 flex-none text-xl text-primary-600" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
