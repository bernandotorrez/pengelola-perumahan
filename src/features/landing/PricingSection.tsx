import { useTranslation } from 'react-i18next';
import { Check } from '@/components/icons';
import { formatRupiah } from '@/lib/format';
import { MAX_TIER_HOMES, PRICE_TIERS, tierMinHomes } from './content';
import { btnAccent, btnAccentOnDark, container, h2, lead } from './styles';

/** Index of the tier shown as the usual choice (a mid-size estate of 201-300 homes). */
const POPULAR_TIER = 2;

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
        <span className="mt-1 inline-flex items-center gap-2 self-start rounded-full bg-primary-900 px-4 py-2 text-[15px] font-bold text-primary-100">
          <Check className="text-lg text-[#e3ae42]" />
          {t('landing.pricing.badge')}
        </span>
      </div>

      <ul className="m-0 flex list-none flex-wrap justify-center gap-4 p-0">
        {PRICE_TIERS.map((tier, index) => {
          const popular = index === POPULAR_TIER;
          return (
            <li
              key={tier.maxHomes}
              className={`relative flex min-w-0 flex-[1_1_230px] flex-col gap-3 rounded-[26px] border-2 bg-white p-5 sm:max-w-[290px] ${
                popular ? 'border-accent-600 shadow-[0_16px_36px_rgba(4,58,48,0.14)]' : 'border-neutral-200'
              }`}
            >
              {popular ? (
                <span className="absolute -top-3.5 left-6 rounded-full bg-accent-600 px-3 py-1 text-xs font-extrabold text-white">
                  {t('landing.pricing.popular')}
                </span>
              ) : null}
              <h3 className="m-0 text-lg font-extrabold text-primary-900">
                {index === 0
                  ? t('landing.pricing.tierUpTo', { to: tier.maxHomes })
                  : t('landing.pricing.tierLabel', { from: tierMinHomes(index), to: tier.maxHomes })}
              </h3>
              <p className="m-0 flex min-w-0 flex-col gap-1">
                <span className="num text-[clamp(1.5rem,2.1vw,2.125rem)] leading-none font-extrabold tracking-tight whitespace-nowrap text-neutral-900">
                  {formatRupiah(tier.price)}
                </span>
                <span className="text-base text-neutral-600">{t('landing.pricing.perMonth')}</span>
              </p>
              <p className="m-0 text-sm text-neutral-600">
                {t('landing.pricing.tierPerHome', { perHome: formatRupiah(Math.round(tier.price / tier.maxHomes)) })}
              </p>
              {demoHref ? (
                <a href={demoHref} className={`${btnAccent} mt-auto`}>
                  {t('landing.pricing.cta')}
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[22px] bg-primary-50 px-7 py-5">
        <div className="flex min-w-0 flex-col gap-1">
          <b className="text-lg text-primary-900">{t('landing.pricing.bigger', { homes: MAX_TIER_HOMES })}</b>
          <span className="text-base text-neutral-700">{t('landing.pricing.biggerBody')}</span>
        </div>
        {demoHref ? (
          <a href={demoHref} className={btnAccentOnDark}>
            {t('landing.pricing.biggerCta')}
          </a>
        ) : null}
      </div>

      <div className="flex flex-col gap-5 rounded-[32px] border-2 border-primary-900 bg-white px-8 py-9">
        <h3 className="m-0 text-xl font-extrabold text-primary-900">{t('landing.pricing.includedTitle')}</h3>
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-x-6 gap-y-3.5 p-0">
          {included.map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-base">
              <Check className="mt-0.5 flex-none text-xl text-primary-600" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
        <p className="m-0 text-sm text-neutral-600">{t('landing.pricing.note')}</p>
      </div>
    </section>
  );
}
