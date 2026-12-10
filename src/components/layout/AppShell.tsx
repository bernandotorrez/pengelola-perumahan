import { Link, useRouterState } from '@tanstack/react-router';
import { Bell, Menu, Shield, Siren } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BottomNav } from './BottomNav';
import { Sidebar } from './Sidebar';
import { AdminIdleWatcher } from '@/features/auth/components/AdminIdleWatcher';

export function WargaAppShell({
  children,
  unreadNotifications = 0,
}: {
  children: ReactNode;
  unreadNotifications?: number;
}) {
  const { t } = useTranslation();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const desktopLinks = [
    { to: '/' as const, label: t('nav.home') },
    { to: '/tagihan' as const, label: t('nav.billing') },
    { to: '/keluarga' as const, label: t('nav.family') },
    { to: '/info' as const, label: t('nav.info') },
    { to: '/kas' as const, label: t('nav.cash') },
    { to: '/akun' as const, label: t('nav.account') },
  ];

  return (
    <div className="flex h-dvh flex-col bg-bg text-text md:block md:h-auto md:min-h-screen">
      <header className="sticky top-0 z-30 shrink-0 border-b border-divider bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1120px] items-center justify-between gap-4 px-4">
          <Link to="/" className="focus-ring text-lg font-bold text-text no-underline">
            {t('app.name')}
          </Link>

          <nav aria-label="Navigasi desktop" className="hidden items-center gap-1 md:flex">
            {desktopLinks.map((item) => {
              const active =
                item.to === '/'
                  ? pathname === '/'
                  : pathname === item.to || pathname.startsWith(`${item.to}/`);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={`focus-ring inline-flex min-h-[44px] items-center rounded-[10px] px-3 py-2 text-sm no-underline ${
                    active
                      ? 'bg-action-soft font-semibold text-action-soft-text'
                      : 'font-medium text-text-muted hover:bg-surface-subtle hover:text-text'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/notifikasi"
              aria-label={
                unreadNotifications > 0
                  ? `${t('nav.notifications')} (${unreadNotifications} belum dibaca)`
                  : t('nav.notifications')
              }
              className="focus-ring relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] border border-divider bg-surface text-text hover:bg-surface-subtle"
            >
              <Bell className="h-5 w-5" aria-hidden="true" />
              {unreadNotifications > 0 ? (
                <span className="num absolute -top-1 -right-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-danger-solid px-1 text-[11px] font-bold text-white">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              ) : null}
            </Link>

            <Link
              to="/darurat"
              className="focus-ring hidden min-h-[44px] items-center gap-1.5 rounded-[10px] bg-panic px-3 py-2 text-sm font-semibold text-white hover:opacity-95 md:inline-flex"
            >
              <Siren className="h-4 w-4" aria-hidden="true" />
              <span>{t('nav.panic')}</span>
            </Link>
          </div>
        </div>
      </header>

      <main
        id="main"
        className="mx-auto w-full max-w-[1120px] flex-1 overflow-y-auto px-4 pt-4 pb-6 md:overflow-visible md:pb-8"
      >
        {children}
      </main>

      <BottomNav />
    </div>
  );
}

export function AdminAppShell({
  children,
  badges,
}: {
  children: ReactNode;
  badges?: Record<string, number>;
}) {
  const { t } = useTranslation();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-bg text-text">
      <AdminIdleWatcher />
      <Sidebar
        badges={badges}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-divider bg-surface px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Buka menu pengurus"
            className="focus-ring inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] border border-border-control text-text hover:bg-surface-subtle"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          <span className="text-base font-bold text-text">{t('app.name')} · Pengurus</span>
          <Link
            to="/"
            className="focus-ring inline-flex min-h-[44px] items-center rounded-[10px] px-2 text-sm font-medium text-action underline"
          >
            Area Warga
          </Link>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1280px] flex-1 p-4 lg:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}

export function SecurityAppShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();

  return (
    <div data-theme="dark" className="min-h-screen bg-bg text-text">
      <header className="sticky top-0 z-30 border-b border-divider bg-surface px-4">
        <div className="mx-auto flex h-16 max-w-[640px] items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-action" aria-hidden="true" />
            <span className="font-bold text-text">{t('app.name')} · Security</span>
          </div>
          <Link
            to="/security/jadwal"
            className="focus-ring inline-flex min-h-[44px] items-center rounded-[10px] px-3 text-sm font-medium text-text hover:bg-surface-subtle"
          >
            Jadwal
          </Link>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-[640px] px-4 py-4">
        {children}
      </main>
    </div>
  );
}
