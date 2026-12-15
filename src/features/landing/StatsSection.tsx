import { useTranslation } from 'react-i18next';
import { Building2 } from '@/components/icons';
import { STATS } from './content';
import { Confetti, Wave } from './decor';
import { container } from './styles';

const DOT_GRID =
  'radial-gradient(circle, rgba(153,212,194,0.28) 1.6px, transparent 1.8px)';

export function StatsSection() {
  const { t } = useTranslation();
  return (
    <section className="relative bg-primary-900 text-[#ecf2ef]">
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-70"
        style={{ backgroundImage: DOT_GRID, backgroundSize: '22px 22px' }}
      />
      <Wave fill="#ffffff" flip />
      <Confetti className="opacity-60" />
      <div className={`${container} relative flex flex-col gap-12 pt-28 pb-12 sm:pt-32`}>
        <div className="flex flex-wrap items-center gap-x-16 gap-y-10">
          <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-3">
            <h2 className="m-0 text-[clamp(1.875rem,3.6vw,2.75rem)] leading-[1.12] font-extrabold tracking-[-0.025em] text-white">
              {t('landing.stats.title')}
            </h2>
            <p className="m-0 max-w-[520px] text-lg text-primary-100">{t('landing.stats.body')}</p>
          </div>
          <dl className="m-0 grid min-w-0 flex-[1_1_420px] grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-x-8 gap-y-8">
            {STATS.map((key) => (
              <div key={key} className="flex flex-col gap-1 border-t border-primary-700 pt-4">
                <dd className="num m-0 order-first text-[clamp(2rem,4vw,3rem)] leading-none font-extrabold tracking-tight text-white">
                  {t(`landing.stats.${key}.value`)}
                </dd>
                <dt className="text-[15px] text-primary-100">{t(`landing.stats.${key}.label`)}</dt>
              </div>
            ))}
          </dl>
        </div>

        <div className="mx-auto -mb-24 flex w-full max-w-[860px] flex-wrap items-center gap-6 rounded-[28px] bg-white p-8 text-neutral-900 shadow-[0_24px_60px_rgba(0,0,0,0.25)] sm:p-10">
          <span className="flex size-16 flex-none items-center justify-center rounded-2xl bg-primary-50 text-[34px] text-primary-700">
            <Building2 />
          </span>
          <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1.5">
            <span className="text-[13px] font-extrabold tracking-[0.1em] text-accent-600 uppercase">
              {t('landing.stats.client.eyebrow')}
            </span>
            <h3 className="m-0 text-2xl font-extrabold tracking-tight text-primary-900">{t('landing.stats.client.title')}</h3>
            <p className="m-0 text-base text-neutral-600">{t('landing.stats.client.text')}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
