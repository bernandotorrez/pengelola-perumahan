import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, Check } from '@/components/icons';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PAINS, ROLES, SAFETY, STEPS, type RoleKey } from './content';
import { container, h2, lead } from './styles';

function Heading({ title, body, className = '' }: { title: string; body: string; className?: string }) {
  return (
    <div className={`flex max-w-[760px] flex-col gap-3 ${className}`}>
      <h2 className={h2}>{title}</h2>
      <p className={lead}>{body}</p>
    </div>
  );
}

export function PainsSection() {
  const { t } = useTranslation();
  return (
    <section className={`${container} flex flex-col gap-10 pt-[88px] pb-[72px]`}>
      <Heading title={t('landing.pains.title')} body={t('landing.pains.body')} />
      <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-6 p-0">
        {PAINS.map((key) => (
          <li key={key} className="flex flex-col gap-3.5 rounded-3xl border border-neutral-200 bg-white p-7">
            <span className="self-start rounded-full bg-neutral-50 px-3 py-1 text-sm font-semibold text-neutral-600 line-through">
              {t(`landing.pains.${key}.from`)}
            </span>
            <ArrowDown className="text-[28px] text-accent-600" />
            <h3 className="m-0 text-[23px] leading-tight font-extrabold tracking-tight text-primary-900">
              {t(`landing.pains.${key}.to`)}
            </h3>
            <p className="m-0 text-base text-neutral-600">{t(`landing.pains.${key}.text`)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function HowSection() {
  const { t } = useTranslation();
  return (
    <section id="cara" className="border-y border-neutral-100 bg-white">
      <div className={`${container} flex flex-col gap-11 py-20`}>
        <Heading title={t('landing.how.title')} body={t('landing.how.body')} />
        <ol className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-8 p-0">
          {STEPS.map((key, i) => (
            <li key={key} className="flex flex-col gap-3 border-t-4 border-primary-600 pt-5">
              <span aria-hidden="true" className="text-[56px] leading-none font-extrabold tracking-[-0.04em] text-primary-200">
                {i + 1}
              </span>
              <h3 className="m-0 text-[22px] leading-tight font-bold">{t(`landing.how.${key}.title`)}</h3>
              <p className="m-0 text-[16.5px] text-neutral-600">{t(`landing.how.${key}.text`)}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function ReasonsSection() {
  const { t } = useTranslation();
  return (
    <section className="bg-[#faf8f5]">
      <div className={`${container} flex flex-col gap-14 pt-20 pb-20`}>
        <div className="mx-auto flex max-w-[780px] flex-col items-center gap-3 text-center">
          <h2 className={h2}>{t('landing.safety.title')}</h2>
          <p className={lead}>{t('landing.safety.body')}</p>
        </div>
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-x-12 gap-y-12 p-0">
          {SAFETY.map(({ key, icon: Icon }) => (
            <li key={key} className="flex flex-col items-center gap-3 text-center">
              <span className="flex size-[60px] items-center justify-center rounded-full bg-primary-50 text-[30px] text-primary-700">
                <Icon />
              </span>
              <h3 className="m-0 text-xl font-extrabold text-neutral-900">{t(`landing.safety.${key}.title`)}</h3>
              <p className="m-0 max-w-[340px] text-base text-neutral-600">{t(`landing.safety.${key}.text`)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function RolesSection() {
  const { t } = useTranslation();
  const [role, setRole] = useState<RoleKey>('warga');

  return (
    <section id="peran" className={`${container} flex flex-col gap-8 pt-24 pb-10`}>
      <Heading title={t('landing.roles.title')} body={t('landing.roles.body')} />
      <Tabs value={role} onValueChange={(value) => setRole(value as RoleKey)} className="flex flex-col gap-8">
        <TabsList
          aria-label={t('landing.roles.pickLabel')}
          className="m-0 w-auto flex-wrap gap-2.5 overflow-visible rounded-none bg-transparent p-0"
        >
          {ROLES.map((key) => (
            <TabsTrigger
              key={key}
              value={key}
              className="min-h-12 rounded-full border-2 border-neutral-400 bg-white px-[26px] text-base font-semibold text-primary-900 outline-offset-2 hover:text-primary-900 focus-visible:outline-2 focus-visible:outline-[#1d5fa8] data-[state=active]:border-primary-900 data-[state=active]:bg-primary-900 data-[state=active]:text-white data-[state=active]:shadow-none"
            >
              {t(`landing.roles.${key}.label`)}
            </TabsTrigger>
          ))}
        </TabsList>
        {ROLES.map((key) => (
          <TabsContent
            key={key}
            value={key}
            className="flex flex-wrap items-center gap-10 rounded-[32px] bg-primary-900 px-10 py-11 text-[#ecf2ef] outline-offset-2 focus-visible:outline-2 focus-visible:outline-[#1d5fa8]"
          >
            <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-3">
              <h3 className="m-0 text-3xl leading-tight font-extrabold tracking-tight text-white">
                {t(`landing.roles.${key}.title`)}
              </h3>
              <p className="m-0 text-[17px] text-primary-100">{t(`landing.roles.${key}.text`)}</p>
            </div>
            <ul className="m-0 flex min-w-0 flex-[1_1_360px] list-none flex-col gap-3.5 p-0">
              {(t(`landing.roles.${key}.points`, { returnObjects: true }) as string[]).map((point) => (
                <li key={point} className="flex items-start gap-3 text-[16.5px]">
                  <Check className="mt-0.5 flex-none text-[22px] text-primary-300" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}
