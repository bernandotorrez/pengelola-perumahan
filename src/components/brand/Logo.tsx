import { useId } from 'react';
import { APP_NAME } from '@/lib/brand';
import { cn } from '@/lib/utils';

interface LogoMarkProps {
  className?: string;
  /** Accessible name. Leave empty when the mark sits next to the wordmark. */
  title?: string;
}

/**
 * The SatuPagar mark: five fence pickets whose rooflines form a house, with the centre
 * picket picked out in terracotta ("satu", one among many). Keep in sync with
 * public/favicon.svg and scripts/generate-brand-assets.mjs.
 */
export function LogoMark({ className, title }: LogoMarkProps) {
  const gradientId = useId();
  return (
    <svg
      viewBox="0 0 64 64"
      className={cn('size-9 shrink-0', className)}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <defs>
        <linearGradient id={gradientId} x1="8" y1="4" x2="58" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#14A688" />
          <stop offset="1" stopColor="#075543" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${gradientId})`} />
      <rect x="8" y="35" width="48" height="4.5" rx="2.25" fill="#BFE9DD" />
      <rect x="8" y="43.5" width="48" height="4.5" rx="2.25" fill="#BFE9DD" />
      <path fill="#FFFFFF" d="M11 29.5 14 25.5 17 29.5V52H11z" />
      <path fill="#FFFFFF" d="M20 24.5 23 20 26 24.5V52H20z" />
      <path fill="#F4A582" d="M29 17 32 11.5 35 17V52H29z" />
      <path fill="#FFFFFF" d="M38 24.5 41 20 44 24.5V52H38z" />
      <path fill="#FFFFFF" d="M47 29.5 50 25.5 53 29.5V52H47z" />
    </svg>
  );
}

interface LogoProps {
  className?: string;
  markClassName?: string;
  /** Wordmark colour for dark or hero backgrounds. */
  tone?: 'default' | 'inverse';
  /** Render only the mark with the app name as its accessible label. */
  markOnly?: boolean;
}

export function Logo({ className, markClassName, tone = 'default', markOnly = false }: LogoProps) {
  if (markOnly) {
    return <LogoMark className={markClassName} title={APP_NAME} />;
  }
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark className={markClassName} />
      <span
        className={cn(
          'text-xl leading-none font-extrabold tracking-tight',
          tone === 'inverse' ? 'text-white' : 'text-text',
        )}
      >
        Satu
        <span className={tone === 'inverse' ? 'text-[#BFE9DD]' : 'text-action'}>Pagar</span>
      </span>
    </span>
  );
}
