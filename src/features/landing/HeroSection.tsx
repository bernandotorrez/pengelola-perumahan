import { useTranslation } from 'react-i18next';
import { Check, PlayCircle } from '@/components/icons';
import { Confetti, Wave } from './decor';
import { HeroIllustration } from './HeroIllustration';
import { container, focusDark } from './styles';

export function HeroSection() {
  const { t } = useTranslation();

  return (
    <div id="atas" className="relative bg-primary-700 text-[#ecf2ef]">
      <Confetti />
      <section
        aria-labelledby="landing-title"
        className={`${container} relative flex flex-wrap items-center gap-12 pt-12 pb-32 sm:pb-36`}
      >
        <div className="flex min-w-0 flex-[1_1_460px] flex-col items-start gap-6">
          <h1
            id="landing-title"
            className="m-0 text-[clamp(2.5rem,5.4vw,4.25rem)] leading-[1.06] font-extrabold tracking-[-0.03em] text-white"
          >
            {t('landing.hero.title')}
          </h1>
          <p className="m-0 max-w-[520px] text-xl leading-[1.55] text-primary-50">{t('landing.hero.body')}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-3">
            <a
              href="#fitur"
              className={`inline-flex min-h-12 items-center gap-2.5 rounded-full py-2 pr-4 text-sm font-extrabold tracking-wide text-white uppercase no-underline ${focusDark}`}
            >
              <PlayCircle className="text-[34px] text-[#7cc3e6]" />
              {t('landing.hero.ctaHow')}
            </a>
            <span className="text-primary-100">{t('landing.hero.or')}</span>
            <a
              href="#harga"
              className={`inline-flex min-h-12 items-center rounded-xl border-2 border-white px-6 text-sm font-extrabold tracking-wide text-white uppercase no-underline hover:bg-primary-800 ${focusDark}`}
            >
              {t('landing.hero.ctaPrice')}
            </a>
          </div>
          <ul className="m-0 mt-3 flex list-none flex-wrap gap-x-7 gap-y-2.5 p-0 text-[15.5px] text-primary-50">
            {(['platforms', 'encrypted', 'price'] as const).map((key) => (
              <li key={key} className="flex items-center gap-2">
                <Check className="text-lg text-[#e3ae42]" />
                {t(`landing.hero.points.${key}`)}
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0 flex-[1_1_420px]">
          <HeroIllustration />
        </div>
      </section>
      <Wave fill="#ffffff" />
    </div>
  );
}
