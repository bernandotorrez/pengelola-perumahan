import { Link, useRouterState } from '@tanstack/react-router';
import {
  BarChart3,
  Building2,
  Calendar,
  Camera,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Coins,
  FileText,
  FolderOpen,
  LayoutDashboard,
  Megaphone,
  MessageSquareWarning,
  Package,
  Receipt,
  Settings,
  Shield,
  ShieldCheck,
  Siren,
  Store,
  Users,
  Vote,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { useState, type ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { SecurityPostContact } from '@/features/home/SecurityPostContact';

export interface SidebarItem {
  to: string;
  labelKey: string;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  badge?: number;
}

export interface SidebarGroup {
  labelKey: string;
  items: SidebarItem[];
}

export const ADMIN_SIDEBAR_GROUPS: SidebarGroup[] = [
  {
    labelKey: 'nav.admin.overview',
    items: [{ to: '/admin', labelKey: 'nav.admin.dashboard', icon: LayoutDashboard }],
  },
  {
    labelKey: 'nav.admin.residents',
    items: [
      { to: '/admin/warga/verifikasi', labelKey: 'nav.admin.household_verify', icon: CheckSquare },
      { to: '/admin/warga', labelKey: 'nav.admin.resident_list', icon: Users },
      { to: '/admin/struktur', labelKey: 'nav.admin.structure', icon: Building2 },
      { to: '/admin/statistik', labelKey: 'nav.admin.statistics', icon: BarChart3 },
    ],
  },
  {
    labelKey: 'nav.admin.finance',
    items: [
      { to: '/admin/tagihan/verifikasi', labelKey: 'nav.admin.payment_verify', icon: CheckSquare },
      { to: '/admin/tagihan', labelKey: 'nav.admin.bills', icon: Receipt },
      { to: '/admin/tagihan/tarif', labelKey: 'nav.admin.rates', icon: Coins },
      { to: '/admin/iuran', labelKey: 'nav.admin.levies', icon: Coins },
      { to: '/admin/kas', labelKey: 'nav.admin.cash_accounts', icon: Wallet },
      { to: '/admin/kas/transaksi', labelKey: 'nav.admin.cash_transactions', icon: FileText },
      { to: '/admin/kas/laporan', labelKey: 'nav.admin.finance_reports', icon: FileText },
      { to: '/admin/kepatuhan', labelKey: 'nav.admin.compliance', icon: BarChart3 },
    ],
  },
  {
    labelKey: 'nav.admin.security',
    items: [
      { to: '/admin/security/jadwal', labelKey: 'nav.admin.security', icon: Shield },
      { to: '/admin/tamu', labelKey: 'nav.admin.tamu', icon: Users },
      { to: '/admin/panic', labelKey: 'nav.admin.panic', icon: Siren },
      { to: '/admin/cctv', labelKey: 'nav.admin.cctv', icon: Camera },
    ],
  },
  {
    labelKey: 'nav.admin.community',
    items: [
      { to: '/admin/pengumuman', labelKey: 'nav.admin.announcements', icon: Megaphone },
      { to: '/admin/kegiatan', labelKey: 'nav.admin.kegiatan', icon: Calendar },
      { to: '/admin/rapat', labelKey: 'nav.admin.rapat', icon: Calendar },
      { to: '/admin/laporan', labelKey: 'nav.admin.laporan', icon: MessageSquareWarning },
      { to: '/admin/aset', labelKey: 'nav.admin.aset', icon: Package },
      { to: '/admin/umkm', labelKey: 'nav.admin.umkm', icon: Store },
      { to: '/admin/voting', labelKey: 'nav.admin.voting', icon: Vote },
    ],
  },
  {
    labelKey: 'nav.admin.operations',
    items: [
      { to: '/admin/dokumen', labelKey: 'nav.admin.documents', icon: FolderOpen },
      { to: '/admin/fasilitas', labelKey: 'nav.admin.fasilitas', icon: Building2 },
      { to: '/admin/maintenance', labelKey: 'nav.admin.maintenance', icon: Wrench },
      { to: '/admin/vendor', labelKey: 'nav.admin.vendor', icon: Store },
    ],
  },
  {
    labelKey: 'nav.admin.settings',
    items: [
      { to: '/admin/pengaturan', labelKey: 'nav.admin.estate_settings', icon: Settings },
      { to: '/admin/pengaturan/peran', labelKey: 'nav.admin.roles', icon: ShieldCheck },
      { to: '/admin/audit', labelKey: 'nav.admin.audit', icon: FileText },
    ],
  },
];

interface SidebarProps {
  groups?: SidebarGroup[];
  badges?: Record<string, number>;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

export function Sidebar({
  groups = ADMIN_SIDEBAR_GROUPS,
  badges = {},
  mobileOpen = false,
  onMobileClose,
}: SidebarProps) {
  const { t } = useTranslation();
  const [collapsed, setCollapsed] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const renderLinks = (isCollapsed: boolean) => (
    <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 py-4">
      {groups.map((group) => (
        <div key={group.labelKey}>
          {!isCollapsed ? (
            <p className="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
              {t(group.labelKey, group.labelKey.split('.').pop() ?? '')}
            </p>
          ) : null}
          <ul className="space-y-1">
            {group.items.map((item) => {
              const Icon = item.icon;
              const active =
                item.to === '/admin'
                  ? pathname === '/admin'
                  : pathname === item.to || pathname.startsWith(`${item.to}/`);
              const count = badges[item.to] ?? item.badge;
              const fallbackLabel = item.labelKey.split('.').pop() ?? item.to;
              const label = t(item.labelKey, fallbackLabel);

              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    title={isCollapsed ? label : undefined}
                    aria-current={active ? 'page' : undefined}
                    onClick={onMobileClose}
                    className={`focus-ring flex min-h-[44px] items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-sm no-underline ${
                      active
                        ? 'bg-action-soft font-semibold text-action-soft-text'
                        : 'font-medium text-text hover:bg-surface-subtle'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon className="h-5 w-5 shrink-0" aria-hidden={true} />
                      {!isCollapsed ? <span className="truncate">{label}</span> : null}
                    </span>
                    {!isCollapsed && count && count > 0 ? (
                      <span className="num rounded-[6px] bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-text">
                        {count}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );

  return (
    <>
      <aside
        aria-label="Menu pengurus"
        className={`hidden shrink-0 flex-col border-r border-divider bg-surface lg:flex ${
          collapsed ? 'w-20' : 'w-[264px]'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-divider px-4">
          {!collapsed ? (
            <Link to="/admin" className="focus-ring text-lg font-bold text-text no-underline">
              {t('app.name')}
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            className="focus-ring inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] text-text-muted hover:bg-surface-subtle hover:text-text"
          >
            {collapsed ? (
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            ) : (
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
        {renderLinks(collapsed)}
        {!collapsed ? (
          <div className="space-y-2 border-t border-divider p-3 text-xs text-text-muted">
            <Link to="/akun" className="focus-ring inline-flex min-h-[44px] items-center underline">
              {t('common.help')}
            </Link>
            <SecurityPostContact />
          </div>
        ) : null}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Menu pengurus">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={onMobileClose}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-[264px] max-w-[85vw] flex-col bg-surface shadow-lg">
            <div className="flex h-16 items-center justify-between border-b border-divider px-4">
              <span className="text-lg font-bold text-text">{t('app.name')}</span>
              <button
                type="button"
                onClick={onMobileClose}
                aria-label={t('common.close')}
                className="focus-ring inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] text-text hover:bg-surface-subtle"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {renderLinks(false)}
          </aside>
        </div>
      ) : null}
    </>
  );
}
