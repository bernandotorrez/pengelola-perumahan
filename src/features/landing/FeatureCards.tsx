import { useTranslation } from 'react-i18next';
import {
  Bell,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  Banknote,
  Megaphone,
  QrCode,
  Receipt,
  ShieldCheck,
  Users,
  Vote,
} from '@/components/icons';
import { formatRupiah } from '@/lib/format';
import { SAMPLE_IPL, SAMPLE_UNIT } from './content';
import { FloatBadge, IllustrationStage } from './decor';
import { SampleQr } from './PhoneScreens';
import { chip, container, focusLight } from './styles';

type CardKey = 'billing' | 'security' | 'guest' | 'community';
const CARDS: readonly CardKey[] = ['billing', 'security', 'guest', 'community'];

const STAGE_BG: Record<CardKey, string> = {
  billing: 'bg-[#fbefe8]',
  security: 'bg-[#e8f5f1]',
  guest: 'bg-[#eaf2fb]',
  community: 'bg-[#fef5e7]',
};

function Illustration({ card }: { card: CardKey }) {
  const { t } = useTranslation();
  const s = (key: string) => t(`landing.features.screen.${key}`);

  switch (card) {
    case 'billing':
      return (
        <IllustrationStage className={STAGE_BG.billing}>
          <div className="w-full max-w-[250px] rounded-2xl bg-white p-4 shadow-[0_12px_32px_rgba(28,36,33,0.12)]">
            <span className="text-xs font-semibold text-neutral-600">
              {t('landing.devices.mock.ipl')} · {s('billingPeriod')}
            </span>
            <span className="num mt-1 block text-[28px] font-extrabold tracking-tight">{formatRupiah(SAMPLE_IPL)}</span>
            <div className="mt-3 flex flex-col gap-2 text-xs">
              <span className="flex items-center justify-between">
                {SAMPLE_UNIT}
                <span className={`rounded-full px-2.5 py-0.5 font-bold ${chip.success}`}>{t('landing.devices.mock.paid')}</span>
              </span>
              <span className="flex items-center justify-between">
                Rumah B-11
                <span className={`rounded-full px-2.5 py-0.5 font-bold ${chip.warning}`}>{t('landing.devices.mock.waiting')}</span>
              </span>
            </div>
          </div>
          <FloatBadge icon={Receipt} className="top-5 left-5" />
          <FloatBadge icon={Banknote} className="right-4 bottom-8" tone="text-accent-600" />
          <FloatBadge icon={CheckCircle2} className="top-9 right-8 size-12 text-[22px]" tone="text-[#157a3d]" />
        </IllustrationStage>
      );
    case 'security':
      return (
        <IllustrationStage className={STAGE_BG.security}>
          <div className="w-full max-w-[250px] rounded-2xl bg-[#c62828] p-4 text-white shadow-[0_12px_32px_rgba(142,27,27,0.3)]">
            <span className="flex items-center gap-2 text-[13px] font-extrabold tracking-wider">
              <Bell className="text-lg" />
              {t('landing.devices.mock.panicAlarm')}
            </span>
            <span className="mt-1 block text-[26px] leading-tight font-extrabold">{SAMPLE_UNIT}</span>
            <span className="mt-3 block rounded-[10px] bg-white py-2 text-center text-sm font-extrabold text-[#8e1b1b]">
              {t('landing.devices.mock.respond')}
            </span>
          </div>
          <FloatBadge icon={ShieldCheck} className="top-5 right-5" />
          <FloatBadge icon={Clock} className="bottom-6 left-5" tone="text-accent-600" />
          <FloatBadge icon={Bell} className="top-8 left-6 size-12 text-[22px]" tone="text-[#c62828]" />
        </IllustrationStage>
      );
    case 'guest':
      return (
        <IllustrationStage className={STAGE_BG.guest}>
          <div className="flex flex-col items-center gap-2 rounded-2xl bg-white p-4 shadow-[0_12px_32px_rgba(28,36,33,0.12)]">
            <span className="text-xs font-bold">{s('guestName')}</span>
            <SampleQr label={s('guestQrLabel')} size={124} />
            <span className="text-[11px] text-neutral-600">{s('guestValid')}</span>
          </div>
          <FloatBadge icon={QrCode} className="top-5 left-6" />
          <FloatBadge icon={Users} className="right-5 bottom-7" tone="text-accent-600" />
          <FloatBadge icon={CheckCircle2} className="top-10 right-8 size-12 text-[22px]" tone="text-[#157a3d]" />
        </IllustrationStage>
      );
    case 'community':
      return (
        <IllustrationStage className={STAGE_BG.community}>
          <div className="flex w-full max-w-[250px] flex-col gap-2.5 rounded-2xl bg-white p-4 text-xs shadow-[0_12px_32px_rgba(28,36,33,0.12)]">
            {(
              [
                ['reportLamp', 'reportInProgress', 'warning'],
                ['reportDrain', 'reportDone', 'success'],
              ] as const
            ).map(([title, status, tone]) => (
              <span key={title} className="flex items-center gap-2.5">
                <span className="size-7 flex-none rounded-full bg-primary-100" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <b className="truncate text-[13px]">{s(title)}</b>
                  <span className={`mt-0.5 self-start rounded-full px-2 py-0.5 text-[11px] font-bold ${chip[tone]}`}>{s(status)}</span>
                </span>
              </span>
            ))}
            <span className="flex flex-col gap-1 border-t border-neutral-100 pt-2.5">
              <span className="flex justify-between font-semibold">
                {s('voteQuestion')}
                <b className="num">70%</b>
              </span>
              <span className="h-2 overflow-hidden rounded-full bg-neutral-100">
                <span className="block h-2 w-[70%] rounded-full bg-primary-600" />
              </span>
            </span>
          </div>
          <FloatBadge icon={ClipboardList} className="top-5 right-6" />
          <FloatBadge icon={Vote} className="bottom-6 left-6" tone="text-accent-600" />
          <FloatBadge icon={Megaphone} className="top-9 left-8 size-12 text-[22px]" />
        </IllustrationStage>
      );
  }
}

export function FeatureCards() {
  const { t } = useTranslation();
  return (
    <section className="bg-white">
      <div className={`${container} flex flex-col gap-14 pt-12 pb-24`}>
        <div className="mx-auto flex max-w-[820px] flex-col items-center gap-3 text-center">
          <h2 className="m-0 text-[clamp(1.875rem,3.6vw,2.75rem)] leading-[1.15] font-extrabold tracking-[-0.025em] text-neutral-900">
            {t('landing.cards.title')}
          </h2>
          <p className="m-0 text-lg text-neutral-600">{t('landing.cards.body')}</p>
        </div>
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] gap-x-14 gap-y-16 p-0">
          {CARDS.map((card) => (
            <li key={card} className="flex flex-col items-center gap-5 text-center">
              <div className="w-full">
                <Illustration card={card} />
              </div>
              <span className="text-[13px] font-extrabold tracking-[0.1em] text-accent-600 uppercase">
                {t(`landing.cards.${card}.eyebrow`)}
              </span>
              <h3 className="m-0 max-w-[420px] text-[28px] leading-[1.2] font-extrabold tracking-[-0.02em] text-neutral-900">
                {t(`landing.cards.${card}.title`)}
              </h3>
              <p className="m-0 max-w-[460px] text-[17px] leading-relaxed text-neutral-600">
                {t(`landing.cards.${card}.text`)}
              </p>
              <a
                href="#fitur"
                className={`inline-flex min-h-11 items-center gap-1 rounded-md text-xs font-extrabold tracking-[0.08em] text-primary-700 uppercase no-underline hover:text-primary-900 ${focusLight}`}
              >
                {t('landing.cards.more')}
                <ChevronRight className="text-base" />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
