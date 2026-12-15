import type { ReactNode } from 'react';
import type { IconComponent } from '@/components/icons';

/** A soft wave that closes a section. `flip` puts it on top of the next one instead. Decorative. */
export function Wave({ fill, flip = false, className = '' }: { fill: string; flip?: boolean; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 1440 90"
      preserveAspectRatio="none"
      className={`pointer-events-none absolute right-0 left-0 block h-[48px] w-full sm:h-[72px] ${flip ? 'top-0 -scale-y-100' : 'bottom-0'} ${className}`}
    >
      <path d="M0 44C220 96 470 6 720 34C960 62 1200 86 1440 24V90H0Z" fill={fill} />
    </svg>
  );
}

const DOTS = [
  { x: '6%', y: '14%', size: 14, color: '#e3ae42', shape: 'rounded-full' },
  { x: '47%', y: '8%', size: 10, color: '#f4a582', shape: 'rounded-full' },
  { x: '93%', y: '22%', size: 16, color: '#5fb9a0', shape: 'rotate-45 rounded-[3px]' },
  { x: '2%', y: '58%', size: 9, color: '#e3ae42', shape: 'rounded-full' },
  { x: '55%', y: '82%', size: 12, color: '#7cc3e6', shape: 'rounded-full' },
  { x: '96%', y: '70%', size: 20, color: '#f4a582', shape: 'rounded-full' },
] as const;

/** Scattered confetti-like shapes behind a section. Decorative only. */
export function Confetti({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}>
      {DOTS.map((dot) => (
        <span
          key={`${dot.x}${dot.y}`}
          className={`absolute block ${dot.shape}`}
          style={{ left: dot.x, top: dot.y, width: dot.size, height: dot.size, backgroundColor: dot.color }}
        />
      ))}
    </div>
  );
}

/** A round white badge that floats beside an illustrated card. Decorative. */
export function FloatBadge({
  icon: Icon,
  className = '',
  tone = 'text-primary-700',
}: {
  icon: IconComponent;
  className?: string;
  tone?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`absolute flex size-14 items-center justify-center rounded-full bg-white text-[26px] shadow-[0_8px_24px_rgba(4,58,48,0.18)] ${tone} ${className}`}
    >
      <Icon />
    </span>
  );
}

/** Stage for an illustrated card: a pale panel, with room around the card for floating badges. */
export function IllustrationStage({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`relative flex h-[270px] items-center justify-center overflow-hidden rounded-[28px] px-10 py-8 text-left ${className}`}
    >
      {children}
    </div>
  );
}
