import { useTranslation } from 'react-i18next';
import { Bell, Check, CheckCircle2 } from '@/components/icons';
import { LogoMark } from '@/components/brand/Logo';
import { APP_NAME } from '@/lib/brand';
import { formatRupiah } from '@/lib/format';
import { SAMPLE_IPL, SAMPLE_UNIT } from './content';
import { btnAccentOnDark, btnGhostOnDark, chip, container, focusDark } from './styles';

export function HeroSection({ demoHref }: { demoHref: string | null }) {
  const { t } = useTranslation();
  const navLink = `rounded-md py-2.5 font-semibold text-primary-100 no-underline hover:text-white ${focusDark}`;

  return (
    <div id="atas" className="bg-primary-900 text-[#ecf2ef]">
      <header>
        <div className={`${container} flex flex-wrap items-center justify-between gap-4 py-[18px]`}>
          <a
            href="#atas"
            className={`inline-flex items-center gap-2.5 rounded-md text-[22px] font-extrabold tracking-tight text-white no-underline ${focusDark}`}
          >
            <LogoMark className="size-[34px]" />
            {APP_NAME}
          </a>
          <nav
            aria-label={t('landing.nav.label')}
            className="flex flex-wrap items-center gap-x-7 gap-y-1.5"
          >
            <a href="#tampilan" className={navLink}>
              {t('landing.nav.devices')}
            </a>
            <a href="#cara" className={navLink}>
              {t('landing.nav.how')}
            </a>
            <a href="#fitur" className={navLink}>
              {t('landing.nav.features')}
            </a>
            <a href="#harga" className={navLink}>
              {t('landing.nav.price')}
            </a>
            <a href="#tanya" className={navLink}>
              {t('landing.nav.faq')}
            </a>
            {demoHref ? (
              <a
                href={demoHref}
                className={`rounded-xl bg-accent-600 px-[22px] py-3 font-semibold text-white no-underline hover:bg-accent-700 ${focusDark}`}
              >
                {t('landing.nav.demo')}
              </a>
            ) : null}
          </nav>
        </div>
      </header>

      <section
        aria-labelledby="landing-title"
        className={`${container} flex flex-wrap items-center gap-14 pt-14 pb-24`}
      >
        <div className="flex min-w-0 flex-[1_1_480px] flex-col items-start gap-[26px]">
          <span className="rounded-full bg-primary-800 px-4 py-[7px] text-sm font-bold text-primary-200">
            {t('landing.hero.eyebrow')}
          </span>
          <h1
            id="landing-title"
            className="m-0 text-[clamp(2.5rem,5.6vw,4.25rem)] leading-[1.05] font-extrabold tracking-[-0.035em] text-white"
          >
            {t('landing.hero.title')}
          </h1>
          <p className="m-0 max-w-[540px] text-xl leading-[1.55] text-primary-100">
            {t('landing.hero.body')}
          </p>
          <div className="mt-1 flex flex-wrap gap-3">
            <a href="#harga" className={btnAccentOnDark}>
              {t('landing.hero.ctaPrice')}
            </a>
            <a href="#cara" className={btnGhostOnDark}>
              {t('landing.hero.ctaHow')}
            </a>
          </div>
          <ul className="m-0 mt-2 flex list-none flex-wrap gap-x-7 gap-y-2.5 p-0 text-[15.5px] text-primary-100">
            {(['platforms', 'encrypted', 'price'] as const).map((key) => (
              <li key={key} className="flex items-center gap-2">
                <Check className="text-lg text-primary-300" />
                {t(`landing.hero.points.${key}`)}
              </li>
            ))}
          </ul>
        </div>

        <div
          aria-hidden="true"
          className="flex min-w-0 flex-[1_1_400px] flex-col items-center gap-4 rounded-[36px] bg-primary-800 px-8 py-9"
        >
          <div className="flex w-full max-w-[340px] flex-col gap-3.5 rounded-[26px] bg-[#faf8f5] p-[22px] text-neutral-900 shadow-[0_18px_40px_rgba(0,0,0,0.28)]">
            <div className="flex items-center justify-between text-sm text-neutral-600">
              <b className="text-neutral-900">{SAMPLE_UNIT}</b>
              <span>{t('landing.sample')}</span>
            </div>
            <div className="flex flex-col gap-1.5 rounded-2xl bg-[#fef5e7] p-4">
              <span className="text-sm font-semibold text-[#7a4505]">
                {t('landing.devices.mock.ipl')} {t('landing.features.screen.billingPeriod')}
              </span>
              <span className="num text-[34px] font-extrabold tracking-tight">
                {formatRupiah(SAMPLE_IPL)}
              </span>
              <span className="self-start rounded-full bg-white px-2.5 py-0.5 text-[13px] font-bold text-[#7a4505]">
                {t('landing.features.screen.billingStatus')}
              </span>
            </div>
            <div className="rounded-xl bg-primary-600 p-3.5 text-center font-bold text-white">
              {t('landing.features.screen.billingSend')}
            </div>
            <div className="flex gap-2.5">
              <div className={`flex-1 rounded-[14px] p-3 text-sm font-semibold ${chip.info}`}>
                {t('landing.devices.mock.guestsToday')}
                <br />
                <span className="text-2xl font-extrabold">2</span>
              </div>
              <div className="flex flex-1 flex-col items-center justify-center gap-0.5 rounded-[14px] bg-[#c62828] p-3 text-sm font-bold text-white">
                <Bell className="text-[22px]" />
                {t('landing.devices.mock.panic')}
              </div>
            </div>
          </div>
          <div className="flex w-full max-w-[300px] items-center gap-3 self-end rounded-[18px] bg-white px-4 py-3.5 text-sm leading-snug text-neutral-900 shadow-[0_10px_28px_rgba(0,0,0,0.22)]">
            <span
              className={`flex size-9 flex-none items-center justify-center rounded-full ${chip.success}`}
            >
              <CheckCircle2 className="text-xl" />
            </span>
            <span>
              <b>{t('landing.hero.verified')}</b>
              <br />
              <span className="text-neutral-600">{t('landing.hero.verifiedBody')}</span>
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
