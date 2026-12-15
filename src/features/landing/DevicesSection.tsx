import { useTranslation } from 'react-i18next';
import { Bell, QrCode, ClipboardList, Megaphone, Vote } from '@/components/icons';
import { formatRupiah } from '@/lib/format';
import { SAMPLE_IPL, SAMPLE_UNIT } from './content';
import { chip, container, h2, lead } from './styles';

const MENU = ['summary', 'payments', 'cash', 'residents', 'announcements', 'reports'] as const;
const RT_BARS = [
  { rt: 'RT 01', pct: 88 },
  { rt: 'RT 02', pct: 74 },
  { rt: 'RT 03', pct: 91 },
  { rt: 'RT 04', pct: 66 },
] as const;
const QUICK = [
  { key: 'quickGuest', icon: QrCode },
  { key: 'quickReport', icon: ClipboardList },
  { key: 'quickVote', icon: Vote },
  { key: 'quickInfo', icon: Megaphone },
] as const;

function Caption({ name, desc }: { name: string; desc: string }) {
  return (
    <figcaption className="flex flex-col gap-0.5 text-center">
      <b className="text-lg text-primary-900">{name}</b>
      <span className="text-[15px] text-neutral-600">{desc}</span>
    </figcaption>
  );
}

function DesktopMock() {
  const { t } = useTranslation();
  return (
    <div
      aria-hidden="true"
      className="overflow-hidden rounded-2xl border border-neutral-300 bg-white shadow-[0_18px_40px_rgba(4,58,48,0.14)]"
    >
      <div className="flex items-center gap-3 border-b border-neutral-200 bg-neutral-50 px-3.5 py-2.5">
        <span className="flex gap-1.5">
          <i className="block size-2.5 rounded-full bg-neutral-300" />
          <i className="block size-2.5 rounded-full bg-neutral-300" />
          <i className="block size-2.5 rounded-full bg-neutral-300" />
        </span>
        <span className="min-w-0 truncate rounded-full bg-white px-3.5 py-0.5 text-xs text-neutral-600">
          {t('landing.devices.mock.url')}
        </span>
      </div>
      <div className="flex flex-wrap bg-[#faf8f5]">
        <div className="flex flex-[0_0_150px] flex-col gap-1.5 bg-primary-900 max-[519px]:hidden px-3 py-4 text-[13px] text-primary-100">
          <b className="mb-2.5 text-[15px] text-white">SatuPagar</b>
          {MENU.map((key, i) => (
            <span
              key={key}
              className={i === 0 ? 'rounded-lg bg-primary-800 px-2.5 py-2 font-bold text-white' : 'px-2.5 py-2'}
            >
              {t(`landing.devices.mock.menu.${key}`)}
            </span>
          ))}
        </div>
        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-3.5 p-[18px]">
          <b className="text-lg text-primary-900">{t('landing.devices.mock.summaryTitle')}</b>
          <div className="flex flex-wrap gap-2.5">
            {(
              [
                ['paid', 412, 'success'],
                ['waiting', 58, 'warning'],
                ['overdue', 30, 'danger'],
              ] as const
            ).map(([key, n, tone]) => (
              <div
                key={key}
                className={`flex-[1_1_90px] rounded-xl px-3 py-2.5 text-xs font-semibold ${chip[tone]}`}
              >
                {t(`landing.devices.mock.${key}`)}
                <br />
                <span className="num text-[22px] font-extrabold">{n}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-2 rounded-xl border border-neutral-100 bg-white px-3.5 py-3 text-xs text-neutral-600">
            <b className="text-[13px] text-neutral-900">{t('landing.devices.mock.complianceByRt')}</b>
            {RT_BARS.map((bar) => (
              <div key={bar.rt} className="flex items-center gap-2.5">
                <span className="w-[42px] flex-none">{bar.rt}</span>
                <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-neutral-100">
                  <span
                    className="block h-2.5 rounded-full bg-primary-600"
                    style={{ width: `${bar.pct}%` }}
                  />
                </span>
                <span className="num w-[34px] flex-none text-right font-bold text-neutral-900">
                  {bar.pct}%
                </span>
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-2 rounded-xl border border-neutral-100 bg-white px-3.5 py-3 text-[13px]">
            <b>{t('landing.devices.mock.awaitingVerification')}</b>
            {['B-11', 'D-02'].map((unit) => (
              <div key={unit} className="flex items-center justify-between gap-2">
                <span>
                  Rumah {unit} · {formatRupiah(SAMPLE_IPL)}
                </span>
                <span className="rounded-lg bg-primary-600 px-3 py-1 text-xs font-bold text-white">
                  {t('landing.devices.mock.verify')}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function TabletMock() {
  const { t } = useTranslation();
  return (
    <div
      aria-hidden="true"
      className="flex flex-col gap-3 rounded-[28px] border-[10px] border-neutral-900 bg-[#faf8f5] p-4 shadow-[0_18px_40px_rgba(4,58,48,0.14)]"
    >
      <div className="flex items-center justify-between text-[13px] text-neutral-600">
        <b className="text-base text-neutral-900">{t('landing.devices.mock.securityPost')}</b>
        <span>{t('landing.devices.mock.morningShift')}</span>
      </div>
      <div className="flex flex-col gap-1.5 rounded-2xl bg-[#c62828] p-4 text-white">
        <span className="flex items-center gap-2 text-[15px] font-extrabold tracking-wider">
          <Bell className="text-xl" />
          {t('landing.devices.mock.panicAlarm')}
        </span>
        <span className="text-[22px] leading-tight font-extrabold">{SAMPLE_UNIT}</span>
        <span className="mt-1.5 rounded-[10px] bg-white p-2.5 text-center font-extrabold text-[#8e1b1b]">
          {t('landing.devices.mock.respond')}
        </span>
      </div>
      <div className="flex flex-col gap-2 rounded-[14px] bg-white px-3.5 py-3 text-[13px]">
        <b>{t('landing.devices.mock.guestsToday')}</b>
        <div className="flex items-center justify-between gap-2">
          <span>{t('landing.devices.mock.courier')}</span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${chip.warning}`}>
            {t('landing.devices.mock.guestWaiting')}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span>Bu Rina</span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${chip.success}`}>
            {t('landing.devices.mock.guestInside')}
          </span>
        </div>
      </div>
      <div className="rounded-xl bg-primary-600 p-3 text-center text-sm font-bold text-white">
        {t('landing.devices.mock.scanGuest')}
      </div>
    </div>
  );
}

function PhoneMock() {
  const { t } = useTranslation();
  return (
    <div
      aria-hidden="true"
      className="flex flex-col gap-[11px] rounded-[32px] border-8 border-neutral-900 bg-[#faf8f5] p-4 shadow-[0_18px_40px_rgba(4,58,48,0.14)]"
    >
      <b className="text-[15px]">{t('landing.devices.mock.hello', { unit: SAMPLE_UNIT })}</b>
      <div className="rounded-xl bg-[#fef5e7] px-3 py-2.5 text-xs font-semibold text-[#7a4505]">
        {t('landing.devices.mock.ipl')}
        <br />
        <span className="num text-xl font-extrabold text-neutral-900">{formatRupiah(SAMPLE_IPL)}</span>
      </div>
      <div className="flex items-center justify-center gap-2 rounded-[14px] bg-[#c62828] p-3.5 font-extrabold text-white">
        <Bell className="text-[22px]" />
        {t('landing.devices.mock.panic')}
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-primary-900">
        {QUICK.map(({ key, icon: Icon }) => (
          <div key={key} className="flex flex-col items-center gap-1 rounded-xl bg-primary-50 px-2 py-2.5">
            <Icon className="text-[22px] text-primary-700" />
            {t(`landing.devices.mock.${key}`)}
          </div>
        ))}
      </div>
    </div>
  );
}

export function DevicesSection() {
  const { t } = useTranslation();
  return (
    <section id="tampilan" className="border-b border-neutral-100 bg-white">
      <div className={`${container} flex flex-col gap-12 pt-[88px] pb-20`}>
        <div className="flex max-w-[760px] flex-col gap-3">
          <h2 className={h2}>{t('landing.devices.title')}</h2>
          <p className={lead}>{t('landing.devices.body')}</p>
        </div>
        <div className="flex flex-wrap items-end justify-center gap-x-8 gap-y-10">
          <figure className="m-0 flex max-w-[720px] min-w-0 flex-[1_1_600px] flex-col gap-4">
            <DesktopMock />
            <Caption name={t('landing.devices.desktop.name')} desc={t('landing.devices.desktop.desc')} />
          </figure>
          <figure className="m-0 flex min-w-0 flex-[0_1_310px] flex-col gap-4">
            <TabletMock />
            <Caption name={t('landing.devices.tablet.name')} desc={t('landing.devices.tablet.desc')} />
          </figure>
          <figure className="m-0 flex min-w-0 flex-[0_1_230px] flex-col gap-4">
            <PhoneMock />
            <Caption name={t('landing.devices.phone.name')} desc={t('landing.devices.phone.desc')} />
          </figure>
        </div>
      </div>
    </section>
  );
}
