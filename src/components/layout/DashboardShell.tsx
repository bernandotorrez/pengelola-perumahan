import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Logo, LogoMark } from '@/components/brand/Logo';
import {
  Bell,
  ChevronRight,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Siren,
  X,
} from '@/components/icons';
import { PullToRefresh } from '@/features/pwa/PullToRefresh';
import { useAuth } from '@/features/auth/useAuth';
import { usePageAccessDenies } from '@/features/rbac/usePageAccessDenies';
import { SecurityPostContact } from '@/features/home/SecurityPostContact';
import { useTenant } from '@/features/tenant/TenantProvider';
import { isBoard } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { filterNav, findActiveNav, NAV_BY_AREA, type NavArea } from './navigation';
import { BOARD_MENU_SEARCH } from './sharedMenuSearch';
import { SidebarNav } from './SidebarNav';

const COLLAPSE_KEY = 'sp.sidebar.collapsed';

interface DashboardShellProps {
  area: NavArea;
  children: ReactNode;
  unreadNotifications?: number;
  badges?: Record<string, number>;
  /** Extra elements rendered before the content, e.g. an idle watcher. */
  extras?: ReactNode;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.slice(0, 2).map((p) => p.charAt(0).toUpperCase());
  return letters.join('') || '?';
}

function useProfileName(userId: string, fallback: string, enabled = true): string {
  const query = useQuery({
    queryKey: ['shell', 'profile-name', userId],
    enabled: enabled && Boolean(userId),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from('profiles')
        .select('full_name')
        .eq('id', userId)
        .maybeSingle();
      return data?.full_name ?? null;
    },
  });
  return query.data ?? fallback;
}

function SidebarBody({
  area,
  pathname,
  collapsed,
  badges,
  onNavigate,
  onExpandRequest,
}: {
  area: NavArea;
  pathname: string;
  collapsed: boolean;
  badges?: Record<string, number>;
  onNavigate?: () => void;
  onExpandRequest?: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { session, claims, signOut } = useAuth();
  const email = session?.user.email ?? '';
  // The platform console never reads estate tables, not even the account's own profile row.
  const name = useProfileName(session?.user.id ?? '', email.split('@')[0] ?? '', area !== 'platform');
  const tenant = useTenant();
  // Page denies (D43) only narrow the admin menu; until they load (or if they fail) the defaults show.
  const denies = usePageAccessDenies(
    claims?.estate_id ?? '',
    area === 'admin' && claims?.aal === 'aal2',
  );
  const groups = useMemo(
    () => filterNav(NAV_BY_AREA[area], area, claims, denies),
    [area, claims, denies],
  );
  const showAdminLink = area === 'warga' && isBoard(claims);
  const showWargaLink = area === 'admin';

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <SidebarNav
          groups={groups}
          pathname={pathname}
          collapsed={collapsed}
          badges={badges}
          onNavigate={onNavigate}
          onExpandRequest={onExpandRequest}
        />
      </div>

      <div className="space-y-3 border-t border-divider p-3">
        {!collapsed && tenant.status === 'found' && area !== 'platform' ? (
          <p className="truncate text-xs font-medium text-text-muted">
            {t('tenant.brand_line', { app: t('app.name'), name: tenant.name })}
          </p>
        ) : null}

        {!collapsed && area !== 'security' && area !== 'platform' ? (
          <div className="space-y-2 text-sm">
            <Link
              to="/akun"
              search={area === 'admin' ? BOARD_MENU_SEARCH : undefined}
              onClick={onNavigate}
              className="sp-focus inline-flex min-h-[40px] items-center font-medium text-text-muted underline-offset-2 hover:text-text hover:underline"
            >
              {t('nav.shell.help')}
            </Link>
            {area === 'admin' ? <SecurityPostContact compact /> : null}
          </div>
        ) : null}

        {showAdminLink || showWargaLink ? (
          <Link
            to={showAdminLink ? '/admin' : '/'}
            onClick={onNavigate}
            title={
              collapsed ? t(showAdminLink ? 'nav.shell.to_admin' : 'nav.shell.to_warga') : undefined
            }
            aria-label={
              collapsed ? t(showAdminLink ? 'nav.shell.to_admin' : 'nav.shell.to_warga') : undefined
            }
            className={cn(
              'sp-focus flex min-h-[44px] items-center gap-2 rounded-xl border border-border-control px-3 text-sm font-semibold text-text no-underline hover:bg-surface-subtle',
              collapsed && 'justify-center px-0',
            )}
          >
            <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
            {!collapsed ? (
              <span>{t(showAdminLink ? 'nav.shell.to_admin' : 'nav.shell.to_warga')}</span>
            ) : null}
          </Link>
        ) : null}

        <div className={cn('flex items-center gap-3', collapsed && 'justify-center')}>
          <span
            aria-hidden="true"
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-action-soft text-sm font-bold text-action-soft-text"
          >
            {initials(name)}
          </span>
          {!collapsed ? (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-text">{name}</p>
              <p className="truncate text-xs text-text-muted">{email}</p>
            </div>
          ) : null}
          <button
            type="button"
            aria-label={t('nav.shell.sign_out')}
            title={t('nav.shell.sign_out')}
            onClick={async () => {
              await signOut();
              await navigate({ to: '/masuk' });
            }}
            className="sp-focus inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-text-muted hover:bg-surface-subtle hover:text-danger-text"
          >
            <LogOut className="size-5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Admin-panel layout shared by every role: persistent left sidebar with parent/submenu
 * navigation (drawer on phones), and a slim top bar for breadcrumb and quick actions.
 */
export function DashboardShell({
  area,
  children,
  unreadNotifications = 0,
  badges,
  extras,
}: DashboardShellProps) {
  const { t } = useTranslation();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
    } catch {
      /* storage can be unavailable in private mode */
    }
  }, [collapsed]);

  const active =
    findActiveNav(NAV_BY_AREA[area], pathname) ??
    (area === 'admin' ? findActiveNav(NAV_BY_AREA.warga, pathname) : null);
  const areaLabel = t(`nav.shell.area_${area}`);
  const crumbs: string[] = [areaLabel];
  if (active) {
    if (!active.group.direct) crumbs.push(t(`nav.menu.${active.group.labelKey}`));
    crumbs.push(t(`nav.menu.${active.item.labelKey}`));
  }

  return (
    <div
      className="min-h-dvh bg-bg text-text lg:flex"
    >
      {extras}

      <aside
        className={cn(
          'sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-divider bg-surface transition-[width] duration-200 lg:flex',
          collapsed ? 'w-[76px]' : 'w-[288px]',
        )}
      >
        <div
          className={cn(
            'flex h-16 shrink-0 items-center border-b border-divider px-4',
            collapsed ? 'justify-center' : 'justify-between',
          )}
        >
          <Link
            to={
              area === 'admin'
                ? '/admin'
                : area === 'security'
                  ? '/security'
                  : area === 'platform'
                    ? '/platform'
                    : '/'
            }
            aria-label={t('app.name')}
            className="sp-focus rounded-xl no-underline"
          >
            {collapsed ? <LogoMark className="size-9" title={t('app.name')} /> : <Logo />}
          </Link>
          {!collapsed ? (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label={t('nav.shell.collapse')}
              title={t('nav.shell.collapse')}
              className="sp-focus inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-text-muted hover:bg-surface-subtle hover:text-text"
            >
              <PanelLeftClose className="size-5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        {collapsed ? (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            aria-label={t('nav.shell.expand')}
            title={t('nav.shell.expand')}
            className="sp-focus mx-auto mt-2 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-text-muted hover:bg-surface-subtle hover:text-text"
          >
            <PanelLeftOpen className="size-5" aria-hidden="true" />
          </button>
        ) : null}
        <div className="min-h-0 flex-1">
          <SidebarBody
            area={area}
            pathname={pathname}
            collapsed={collapsed}
            badges={badges}
            onExpandRequest={() => setCollapsed(false)}
          />
        </div>
      </aside>

      <DialogPrimitive.Root open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-backdrop backdrop-blur-[2px] lg:hidden" />
          <DialogPrimitive.Content
                  className="fixed inset-y-0 left-0 z-50 flex w-[300px] max-w-[88vw] flex-col bg-surface text-text shadow-lg outline-none lg:hidden"
          >
            <DialogPrimitive.Title className="sr-only">
              {t('nav.shell.main_menu')}
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">
              {t('app.name')} · {areaLabel}
            </DialogPrimitive.Description>
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-divider px-4">
              <Logo />
              <DialogPrimitive.Close
                aria-label={t('nav.shell.close_menu')}
                className="sp-focus inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-text hover:bg-surface-subtle"
              >
                <X className="size-5" aria-hidden="true" />
              </DialogPrimitive.Close>
            </div>
            <div className="min-h-0 flex-1">
              <SidebarBody
                area={area}
                pathname={pathname}
                collapsed={false}
                badges={badges}
                onNavigate={() => setDrawerOpen(false)}
              />
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2 border-b border-divider bg-surface/90 px-3 backdrop-blur-md sm:px-5 lg:px-8">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label={t('nav.shell.open_menu')}
            aria-expanded={drawerOpen}
            className="sp-focus inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-divider text-text hover:bg-surface-subtle lg:hidden"
          >
            <Menu className="size-5" aria-hidden="true" />
          </button>

          <nav aria-label={t('nav.shell.breadcrumb')} className="min-w-0 flex-1">
            <ol className="flex min-w-0 items-center gap-1.5 text-sm text-text-muted">
              {crumbs.map((crumb, index) => {
                const last = index === crumbs.length - 1;
                return (
                  <li
                    key={`${crumb}-${index}`}
                    className={cn('flex min-w-0 items-center gap-1.5', !last && 'hidden sm:flex')}
                  >
                    {index > 0 ? (
                      <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
                    ) : null}
                    <span
                      aria-current={last ? 'page' : undefined}
                      className={cn('truncate', last && 'font-semibold text-text')}
                    >
                      {crumb}
                    </span>
                  </li>
                );
              })}
            </ol>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {area === 'warga' ? (
              <Link
                to="/darurat"
                className="sp-focus inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-panic px-3.5 text-sm font-bold text-white no-underline shadow-sm hover:brightness-95 sm:px-4"
              >
                <Siren className="size-5" aria-hidden="true" />
                <span>{t('nav.panic')}</span>
              </Link>
            ) : null}
            {area !== 'platform' ? (
              <Link
                to={area === 'security' ? '/security/notifikasi' : '/notifikasi'}
                search={area === 'admin' ? BOARD_MENU_SEARCH : undefined}
                aria-label={
                  unreadNotifications > 0
                    ? `${t('nav.notifications')} (${unreadNotifications} belum dibaca)`
                    : t('nav.notifications')
                }
                className="sp-focus relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-divider bg-surface text-text hover:bg-surface-subtle"
              >
                <Bell className="size-5" aria-hidden="true" />
                {unreadNotifications > 0 ? (
                  <span className="num absolute -top-1.5 -right-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-danger-solid px-1 text-[11px] font-bold text-white">
                    {unreadNotifications > 99 ? '99+' : unreadNotifications}
                  </span>
                ) : null}
              </Link>
            ) : null}
          </div>
        </header>

        <main
          id="main"
          className={cn(
            'mx-auto w-full flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-8',
            area === 'security' ? 'max-w-[760px]' : 'max-w-[1360px]',
          )}
        >
          <PullToRefresh key={pathname} />
          {children}
        </main>
      </div>
    </div>
  );
}
