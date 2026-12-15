import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MORE_FEATURES, SHOWCASE_FEATURES, type ShowcaseKey } from './content';
import { PhoneScreen } from './PhoneScreens';
import { container, h2, lead } from './styles';

export function FeaturesSection() {
  const { t } = useTranslation();
  const [active, setActive] = useState<ShowcaseKey>('panic');

  return (
    <section id="fitur" className={`${container} flex flex-col gap-10 pt-24 pb-20`}>
      <div className="flex max-w-[760px] flex-col gap-3">
        <h2 className={h2}>{t('landing.features.title')}</h2>
        <p className={lead}>{t('landing.features.body')}</p>
      </div>

      <Tabs
        value={active}
        onValueChange={(value) => setActive(value as ShowcaseKey)}
        orientation="vertical"
        className="flex flex-wrap items-center justify-between gap-12"
      >
        <TabsList
          aria-label={t('landing.features.pickLabel')}
          className="m-0 min-w-0 flex-[1_1_440px] flex-col gap-3 overflow-visible rounded-none bg-transparent p-0"
        >
          {SHOWCASE_FEATURES.map(({ key, icon: Icon }) => (
            <TabsTrigger
              key={key}
              value={key}
              className="group h-auto w-full items-start justify-start gap-4 rounded-[20px] border-2 border-neutral-200 bg-white px-[22px] py-4 text-left text-neutral-900 outline-offset-2 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-[#1d5fa8] data-[state=active]:border-primary-600 data-[state=active]:bg-primary-50 data-[state=active]:text-neutral-900 data-[state=active]:shadow-none"
            >
              <span className="flex size-12 flex-none items-center justify-center rounded-[14px] bg-primary-50 text-[26px] text-primary-700 group-data-[state=active]:bg-primary-900 group-data-[state=active]:text-primary-200">
                <Icon />
              </span>
              <span className="flex min-w-0 flex-col gap-1.5 self-center group-data-[state=active]:self-start">
                <b className="text-[19px] leading-tight text-neutral-900 group-data-[state=active]:text-[21px] group-data-[state=active]:text-primary-900">
                  {t(`landing.features.${key}.title`)}
                </b>
                <span className="hidden text-[16.5px] leading-normal font-normal text-neutral-700 group-data-[state=active]:block">
                  {t(`landing.features.${key}.text`)}
                </span>
              </span>
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="mx-auto flex min-w-0 flex-[0_1_320px] flex-col items-center gap-3">
          <div className="flex min-h-[560px] w-full max-w-[300px] flex-col rounded-[40px] border-[10px] border-neutral-900 bg-[#faf8f5] px-[18px] py-5 shadow-[0_20px_44px_rgba(4,58,48,0.18)]">
            {SHOWCASE_FEATURES.map(({ key }) => (
              <TabsContent key={key} value={key} className="flex flex-1 flex-col gap-3.5 p-0 text-neutral-900">
                <PhoneScreen screen={key} />
              </TabsContent>
            ))}
          </div>
          <span className="text-[13px] text-neutral-500">{t('landing.features.phoneCaption')}</span>
        </div>
      </Tabs>

      <h3 className="m-0 mt-6 text-[26px] font-extrabold tracking-tight text-primary-900">
        {t('landing.features.more')}
      </h3>
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(250px,1fr))] gap-5 p-0">
        {MORE_FEATURES.map(({ key, icon: Icon }) => (
          <li key={key} className="flex flex-col gap-3 rounded-[22px] border border-neutral-200 bg-white p-6">
            <span className="flex size-12 items-center justify-center rounded-[14px] bg-primary-50 text-[26px] text-primary-700">
              <Icon />
            </span>
            <h4 className="m-0 text-[19px] leading-tight font-bold">{t(`landing.features.${key}.title`)}</h4>
            <p className="m-0 text-[15.5px] leading-normal text-neutral-600">
              {t(`landing.features.${key}.text`)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
