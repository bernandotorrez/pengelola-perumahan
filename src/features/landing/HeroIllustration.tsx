import { Bell, CheckCircle2, QrCode, ShieldCheck } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { formatRupiah } from '@/lib/format';
import { SAMPLE_IPL, SAMPLE_UNIT } from './content';
import { FloatBadge } from './decor';

const PICKETS = Array.from({ length: 19 }, (_, i) => 36 + i * 24);

/** Flat street scene (houses behind a fence) with a phone card and floating badges on top. */
export function HeroIllustration({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <div aria-hidden="true" className="relative mx-auto w-full max-w-[560px]">
      <svg viewBox="0 0 520 400" className="block h-auto w-full" focusable="false">
        <circle cx="262" cy="196" r="176" fill="#0b7a64" />
        <circle cx="446" cy="82" r="26" fill="#e3ae42" />
        <ellipse cx="260" cy="352" rx="240" ry="26" fill="#064c3e" />
        {/* left house */}
        <rect x="56" y="232" width="116" height="112" fill="#faf8f5" />
        <polygon points="46,238 114,172 182,238" fill="#b4532a" />
        <rect x="98" y="286" width="32" height="58" rx="3" fill="#0b7a64" />
        <rect x="68" y="250" width="26" height="24" rx="3" fill="#cceae0" />
        <rect x="134" y="250" width="26" height="24" rx="3" fill="#cceae0" />
        {/* middle house */}
        <rect x="192" y="196" width="136" height="148" fill="#ffffff" />
        <polygon points="180,202 260,128 340,202" fill="#f4a582" />
        <rect x="244" y="276" width="32" height="68" rx="3" fill="#08614f" />
        <rect x="206" y="222" width="30" height="28" rx="3" fill="#cceae0" />
        <rect x="284" y="222" width="30" height="28" rx="3" fill="#cceae0" />
        {/* right house */}
        <rect x="348" y="236" width="116" height="108" fill="#faf8f5" />
        <polygon points="338,242 406,178 474,242" fill="#e3ae42" />
        <rect x="390" y="288" width="32" height="56" rx="3" fill="#b4532a" />
        <rect x="360" y="256" width="26" height="24" rx="3" fill="#cceae0" />
        <rect x="426" y="256" width="26" height="24" rx="3" fill="#cceae0" />
        {/* trees */}
        <rect x="28" y="296" width="8" height="48" fill="#064c3e" />
        <circle cx="32" cy="276" r="30" fill="#2c9c80" />
        <rect x="486" y="300" width="8" height="44" fill="#064c3e" />
        <circle cx="490" cy="282" r="26" fill="#5fb9a0" />
        {/* fence */}
        <rect x="24" y="312" width="472" height="7" rx="3.5" fill="#bfe9dd" />
        <rect x="24" y="334" width="472" height="7" rx="3.5" fill="#bfe9dd" />
        {PICKETS.map((x) => (
          <path key={x} d={`M${x} 354V298l7-9 7 9v56z`} fill={x === 252 ? '#f4a582' : '#ffffff'} />
        ))}
      </svg>

      <div className="absolute top-[2%] right-[0%] w-[44%] min-w-[168px] rounded-2xl bg-[#faf8f5] p-3.5 text-neutral-900 shadow-[0_18px_40px_rgba(0,0,0,0.25)]">
        <div className="flex items-center justify-between text-[11px] text-neutral-600">
          <b className="text-neutral-900">{SAMPLE_UNIT}</b>
          <span>{t('landing.sample')}</span>
        </div>
        <div className="mt-2 rounded-xl bg-[#fef5e7] p-2.5">
          <span className="block text-[11px] font-semibold text-[#7a4505]">{t('landing.devices.mock.ipl')}</span>
          <span className="num block text-xl font-extrabold tracking-tight">{formatRupiah(SAMPLE_IPL)}</span>
        </div>
        <div className="mt-2 rounded-lg bg-primary-600 py-2 text-center text-xs font-bold text-white">
          {t('landing.features.screen.billingSend')}
        </div>
      </div>

      {compact ? null : (
        <div className="absolute bottom-[10%] left-[0%] flex w-[56%] min-w-[190px] items-center gap-2.5 rounded-2xl bg-white px-3.5 py-3 text-[12px] leading-snug text-neutral-900 shadow-[0_10px_28px_rgba(0,0,0,0.22)]">
          <span className="flex size-8 flex-none items-center justify-center rounded-full bg-[#e9f7ee] text-lg text-[#0f5c2d]">
            <CheckCircle2 />
          </span>
          <span>
            <b>{t('landing.hero.verified')}</b>
            <br />
            <span className="text-neutral-600">{t('landing.hero.verifiedBody')}</span>
          </span>
        </div>
      )}

      <FloatBadge icon={Bell} tone="text-[#c62828]" className="top-[6%] left-[4%]" />
      <FloatBadge icon={QrCode} className="top-[46%] right-[-2%]" />
      <FloatBadge icon={ShieldCheck} className="bottom-[34%] left-[-2%]" />
    </div>
  );
}
