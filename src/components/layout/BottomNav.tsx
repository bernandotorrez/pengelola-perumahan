import { Link, useRouterState } from '@tanstack/react-router';
import { Home, Megaphone, Receipt, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PanicNavButton } from './PanicNavButton';

function isPathActive(currentPath: string, target: string): boolean {
  if (target === '/') {
    return currentPath === '/';
  }
  return currentPath === target || currentPath.startsWith(`${target}/`);
}

export function BottomNav() {
  const { t } = useTranslation();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const items = [
    { to: '/' as const, label: t('nav.home'), icon: Home },
    { to: '/tagihan' as const, label: t('nav.billing'), icon: Receipt },
    { to: '/info' as const, label: t('nav.info'), icon: Megaphone },
    { to: '/akun' as const, label: t('nav.account'), icon: User },
  ];

  const homeActive = isPathActive(pathname, '/');
  const billingActive = isPathActive(pathname, '/tagihan');
  const panicActive = isPathActive(pathname, '/darurat');
  const infoActive = isPathActive(pathname, '/info');
  const accountActive = isPathActive(pathname, '/akun');

  const states = [homeActive, billingActive, infoActive, accountActive];

  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-divider bg-surface pb-[env(safe-area-inset-bottom)] shadow-sm md:hidden"
    >
      <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center px-1">
        {items.slice(0, 2).map((item, idx) => {
          const Icon = item.icon;
          const active = states[idx] ?? false;
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              className={`focus-ring relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-[10px] px-1 py-1 text-xs no-underline ${
                active ? 'font-bold text-action' : 'font-medium text-text-muted hover:text-text'
              }`}
            >
              {active ? (
                <span
                  aria-hidden="true"
                  className="absolute top-0 h-0.5 w-8 rounded-full bg-action"
                />
              ) : null}
              <Icon className="h-5 w-5" strokeWidth={active ? 2.5 : 2} aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}

        <div className="flex items-center justify-center">
          <PanicNavButton active={panicActive} />
        </div>

        {items.slice(2).map((item, idx) => {
          const Icon = item.icon;
          const active = states[idx + 2] ?? false;
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              className={`focus-ring relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-[10px] px-1 py-1 text-xs no-underline ${
                active ? 'font-bold text-action' : 'font-medium text-text-muted hover:text-text'
              }`}
            >
              {active ? (
                <span
                  aria-hidden="true"
                  className="absolute top-0 h-0.5 w-8 rounded-full bg-action"
                />
              ) : null}
              <Icon className="h-5 w-5" strokeWidth={active ? 2.5 : 2} aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
