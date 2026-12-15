import { useTranslation } from 'react-i18next';
import { Bell, Camera, Check } from '@/components/icons';
import { formatRupiah } from '@/lib/format';
import { SAMPLE_IPL, type ShowcaseKey } from './content';
import { chip } from './styles';

const MODULES =
  'M9 0h2v2H9z M12 1h1v2h-1z M8 4h3v1H8z M9 7h1v3H9z M11 8h3v1h-3z M15 8h2v2h-2z M18 9h3v1h-3z M8 11h2v2H8z M12 11h1v3h-1z M14 12h3v1h-3z M18 12h2v3h-2z M8 15h3v1H8z M12 16h2v2h-2z M15 15h1v3h-1z M17 17h4v1h-4z M9 18h2v3H9z M14 19h3v2h-3z M19 19h2v2h-2z';

/** A decorative stand-in for a QR code (not scannable). */
export function SampleQr({ label, size = 168 }: { label: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 21 21"
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect width="21" height="21" fill="#fff" />
      <path d="M0 0h7v7H0z M14 0h7v7h-7z M0 14h7v7H0z" fill="#1c2421" />
      <path d="M1 1h5v5H1z M15 1h5v5h-5z M1 15h5v5H1z" fill="#fff" />
      <path d="M2 2h3v3H2z M16 2h3v3h-3z M2 16h3v3H2z" fill="#1c2421" />
      <path d={MODULES} fill="#1c2421" />
    </svg>
  );
}

const primaryBtn = 'rounded-xl bg-primary-600 p-3.5 text-center font-bold text-white';

function Title({ children }: { children: string }) {
  return <b className="text-[17px]">{children}</b>;
}

function Bar({ label, pct, tone }: { label: string; pct: number; tone: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex justify-between">
        <span>{label}</span>
        <b className="num">{pct}%</b>
      </span>
      <span className="h-3 overflow-hidden rounded-full bg-neutral-100">
        <span className={`block h-3 ${tone}`} style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

export function PhoneScreen({ screen }: { screen: ShowcaseKey }) {
  const { t } = useTranslation();
  const s = (key: string) => t(`landing.features.screen.${key}`);

  switch (screen) {
    case 'panic':
      return (
        <>
          <Title>{s('panicTitle')}</Title>
          <div className="flex justify-center py-8">
            <div className="flex size-[150px] flex-col items-center justify-center gap-1.5 rounded-full bg-[#c62828] text-[17px] font-extrabold text-white shadow-[0_0_0_12px_#fdecec,0_0_0_24px_#fef6f6]">
              <Bell className="text-[52px]" />
              {t('landing.devices.mock.panic')}
            </div>
          </div>
          <p className="m-0 text-center text-sm text-neutral-600">{s('panicHint')}</p>
          <div className={`flex items-start gap-2.5 rounded-[14px] p-3.5 text-[13px] leading-snug ${chip.success}`}>
            <Check className="mt-0.5 flex-none text-xl" />
            <span>
              <b>{s('panicSentTitle')}</b>
              <br />
              {s('panicSentBody')}
            </span>
          </div>
        </>
      );
    case 'billing':
      return (
        <>
          <Title>{s('billingTitle')}</Title>
          <div className="flex flex-col gap-1.5 rounded-2xl bg-[#fef5e7] p-4">
            <span className="text-[13px] font-semibold text-[#7a4505]">{s('billingPeriod')}</span>
            <span className="num text-[32px] font-extrabold tracking-tight">{formatRupiah(SAMPLE_IPL)}</span>
            <span className="self-start rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-[#7a4505]">
              {s('billingStatus')}
            </span>
          </div>
          <div className="flex flex-col items-center gap-1.5 rounded-[14px] border-2 border-dashed border-neutral-400 px-3 py-5 text-[13px] text-neutral-600">
            <Camera className="text-[28px]" />
            {s('billingFile')}
          </div>
          <div className={primaryBtn}>{s('billingSend')}</div>
          <p className="m-0 text-center text-[13px] text-neutral-600">{s('billingNote')}</p>
        </>
      );
    case 'guest':
      return (
        <>
          <Title>{s('guestTitle')}</Title>
          <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-neutral-200 bg-white p-4">
            <span className="text-sm font-bold">{s('guestName')}</span>
            <SampleQr label={s('guestQrLabel')} />
            <span className="text-[13px] text-neutral-600">{s('guestValid')}</span>
          </div>
          <div className="rounded-xl border-2 border-primary-600 p-3 text-center font-bold text-primary-700">
            {s('guestShare')}
          </div>
          <p className="m-0 text-center text-[13px] text-neutral-600">{s('guestNote')}</p>
        </>
      );
    case 'report':
      return (
        <>
          <Title>{s('reportTitle')}</Title>
          {(
            [
              ['reportLamp', 'reportInProgress', 'warning'],
              ['reportDrain', 'reportDone', 'success'],
              ['reportFence', 'reportNew', 'info'],
            ] as const
          ).map(([title, status, tone]) => (
            <div
              key={title}
              className="flex flex-col gap-1.5 rounded-[14px] border border-neutral-200 bg-white px-3.5 py-3 text-sm"
            >
              <b>{s(title)}</b>
              <span className={`self-start rounded-full px-2.5 py-0.5 text-xs font-bold ${chip[tone]}`}>
                {s(status)}
              </span>
            </div>
          ))}
          <div className={`${primaryBtn} mt-auto`}>{s('reportCreate')}</div>
        </>
      );
    case 'vote':
      return (
        <>
          <Title>{s('voteTitle')}</Title>
          <div className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-4 text-sm">
            <b className="text-[15px] leading-snug">{s('voteQuestion')}</b>
            <Bar label={s('voteAgree')} pct={70} tone="bg-primary-600" />
            <Bar label={s('voteDisagree')} pct={30} tone="bg-neutral-500" />
          </div>
          <div className={primaryBtn}>{s('voteCast')}</div>
          <p className="m-0 text-center text-[13px] text-neutral-600">{s('voteNote')}</p>
        </>
      );
  }
}
