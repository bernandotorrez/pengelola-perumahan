import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Logo } from '@/components/brand/Logo';
import { CircleCheck } from '@/components/icons';
import { useTenantName } from '@/features/tenant/TenantProvider';
import { APP_TAGLINE } from '@/lib/brand';
import { cn } from '@/lib/utils';

const HIGHLIGHT_KEYS = ['billing', 'security', 'community'] as const;

/**
 * Shell for every signed-out screen: a brand panel on wide screens and a compact brand
 * header on phones, with the form column always inside `main#main`.
 */
export function AuthLayout({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const { t } = useTranslation();
  const estateName = useTenantName();

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="sp-hero hidden flex-col justify-between p-12 lg:flex">
        <Logo tone="inverse" markClassName="size-11" className="text-2xl" />
        <div className="max-w-md space-y-6">
          <p className="text-4xl leading-tight font-extrabold tracking-tight">{APP_TAGLINE}</p>
          <p className="sp-hero-muted text-lg">{t('authLayout.lead')}</p>
          <ul className="space-y-3">
            {HIGHLIGHT_KEYS.map((key) => (
              <li key={key} className="flex items-start gap-3">
                <CircleCheck className="mt-1 size-5 shrink-0 text-[#BFE9DD]" aria-hidden="true" />
                <span>{t(`authLayout.points.${key}`)}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="sp-hero-muted text-sm">
          {estateName ? t('tenant.brand_line', { app: t('app.name'), name: estateName }) : t('app.subtitle')}
        </p>
      </div>

      <main id="main" className="flex flex-col justify-center px-4 py-8 sm:px-8">
        <div className={cn('mx-auto w-full', wide ? 'max-w-xl' : 'max-w-md')}>
          <div className="mb-6 lg:hidden">
            <Logo />
            {estateName ? <p className="mt-2 text-sm font-medium text-text-muted">{estateName}</p> : null}
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
