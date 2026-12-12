import {
  Building2,
  Camera,
  CalendarDays,
  ChartColumn,
  ClipboardList,
  Coins,
  Database,
  FileText,
  FolderOpen,
  HandHeart,
  Home,
  LayoutDashboard,
  Megaphone,
  MessageSquareWarning,
  Package,
  QrCode,
  Receipt,
  ScrollText,
  Settings,
  Shield,
  ShieldCheck,
  Siren,
  Store,
  Ticket,
  User,
  UserCheck,
  Users,
  Vote,
  Wallet,
  Wrench,
  type IconComponent,
} from '@/components/icons';

export interface NavItem {
  /** Route path. */
  to: string;
  /** i18n key under `nav.menu`. */
  labelKey: string;
  icon: IconComponent;
  /** Only highlight on an exact path match (dashboards / home). */
  exact?: boolean;
}

export interface NavGroup {
  id: string;
  labelKey: string;
  icon: IconComponent;
  /** One item and `direct` renders the group as a plain link, no submenu. */
  items: NavItem[];
  direct?: boolean;
}

export type NavArea = 'warga' | 'admin' | 'security';

const direct = (id: string, item: NavItem): NavGroup => ({
  id,
  labelKey: item.labelKey,
  icon: item.icon,
  items: [item],
  direct: true,
});

export const ADMIN_NAV: NavGroup[] = [
  direct('dashboard', { to: '/admin', labelKey: 'dashboard', icon: LayoutDashboard, exact: true }),
  {
    id: 'master',
    labelKey: 'master',
    icon: Database,
    items: [
      { to: '/admin/warga', labelKey: 'resident_list', icon: Users },
      { to: '/admin/struktur', labelKey: 'structure', icon: Building2 },
      { to: '/admin/tagihan/tarif', labelKey: 'rates', icon: Coins },
      { to: '/admin/iuran', labelKey: 'levy_types', icon: ClipboardList },
      { to: '/admin/kas', labelKey: 'cash_accounts', icon: Wallet },
      { to: '/admin/aset', labelKey: 'assets', icon: Package },
      { to: '/admin/fasilitas', labelKey: 'facilities', icon: Building2 },
      { to: '/admin/vendor', labelKey: 'vendors', icon: Store },
    ],
  },
  {
    id: 'population',
    labelKey: 'population',
    icon: Users,
    items: [
      { to: '/admin/warga/verifikasi', labelKey: 'household_verify', icon: UserCheck },
      { to: '/admin/statistik', labelKey: 'statistics', icon: ChartColumn },
    ],
  },
  {
    id: 'finance',
    labelKey: 'finance',
    icon: Wallet,
    items: [
      { to: '/admin/tagihan/verifikasi', labelKey: 'payment_verify', icon: UserCheck },
      { to: '/admin/tagihan', labelKey: 'bills', icon: Receipt },
      { to: '/admin/kas/transaksi', labelKey: 'cash_transactions', icon: Coins },
      { to: '/admin/kas/laporan', labelKey: 'finance_reports', icon: FileText },
      { to: '/admin/kepatuhan', labelKey: 'compliance', icon: ChartColumn },
    ],
  },
  {
    id: 'security',
    labelKey: 'security',
    icon: ShieldCheck,
    items: [
      { to: '/admin/security/jadwal', labelKey: 'security_schedule', icon: CalendarDays },
      { to: '/admin/tamu', labelKey: 'visitors', icon: Ticket },
      { to: '/admin/panic', labelKey: 'panic_history', icon: Siren },
      { to: '/admin/cctv', labelKey: 'cctv', icon: Camera },
    ],
  },
  {
    id: 'community',
    labelKey: 'community',
    icon: Megaphone,
    items: [
      { to: '/admin/pengumuman', labelKey: 'announcements', icon: Megaphone },
      { to: '/admin/kegiatan', labelKey: 'events', icon: CalendarDays },
      { to: '/admin/rapat', labelKey: 'meetings', icon: ScrollText },
      { to: '/admin/voting', labelKey: 'voting', icon: Vote },
      { to: '/admin/laporan', labelKey: 'reports', icon: MessageSquareWarning },
      { to: '/admin/umkm', labelKey: 'umkm', icon: Store },
    ],
  },
  {
    id: 'operations',
    labelKey: 'operations',
    icon: Wrench,
    items: [
      { to: '/admin/dokumen', labelKey: 'documents', icon: FolderOpen },
      { to: '/admin/maintenance', labelKey: 'maintenance', icon: Wrench },
    ],
  },
  {
    id: 'settings',
    labelKey: 'settings',
    icon: Settings,
    items: [
      { to: '/admin/pengaturan', labelKey: 'estate_settings', icon: Settings, exact: true },
      { to: '/admin/pengaturan/peran', labelKey: 'roles', icon: ShieldCheck },
      { to: '/admin/audit', labelKey: 'audit', icon: FileText },
    ],
  },
];

export const RESIDENT_NAV: NavGroup[] = [
  direct('home', { to: '/', labelKey: 'home', icon: Home, exact: true }),
  {
    id: 'finance',
    labelKey: 'finance_resident',
    icon: Wallet,
    items: [
      { to: '/tagihan', labelKey: 'my_bills', icon: Receipt },
      { to: '/tagihan/riwayat', labelKey: 'payment_history', icon: FileText },
      { to: '/kas', labelKey: 'cash_summary', icon: Coins },
    ],
  },
  {
    id: 'household',
    labelKey: 'household',
    icon: Users,
    items: [
      { to: '/keluarga', labelKey: 'family', icon: Users },
      { to: '/tamu', labelKey: 'guests', icon: Ticket },
    ],
  },
  {
    id: 'safety',
    labelKey: 'safety',
    icon: ShieldCheck,
    items: [
      { to: '/darurat', labelKey: 'emergency', icon: Siren },
      { to: '/cctv', labelKey: 'cctv', icon: Camera },
    ],
  },
  {
    id: 'information',
    labelKey: 'information',
    icon: Megaphone,
    items: [
      { to: '/info', labelKey: 'announcements', icon: Megaphone },
      { to: '/kegiatan', labelKey: 'events', icon: CalendarDays },
      { to: '/voting', labelKey: 'voting', icon: Vote },
      { to: '/dokumen', labelKey: 'documents', icon: FolderOpen },
    ],
  },
  {
    id: 'services',
    labelKey: 'services',
    icon: HandHeart,
    items: [
      { to: '/lapor', labelKey: 'report_issue', icon: MessageSquareWarning },
      { to: '/aset', labelKey: 'borrow_assets', icon: Package },
      { to: '/umkm', labelKey: 'umkm', icon: Store },
    ],
  },
  {
    id: 'account',
    labelKey: 'account',
    icon: User,
    items: [
      { to: '/akun', labelKey: 'profile', icon: User },
      { to: '/notifikasi', labelKey: 'notifications', icon: Megaphone },
    ],
  },
];

export const SECURITY_NAV: NavGroup[] = [
  direct('home', { to: '/security', labelKey: 'security_home', icon: Shield, exact: true }),
  {
    id: 'visitors',
    labelKey: 'visitors',
    icon: Ticket,
    items: [
      { to: '/security/scan', labelKey: 'scan_qr', icon: QrCode },
      { to: '/security/tamu', labelKey: 'visitors_inside', icon: Users, exact: true },
      { to: '/security/tamu/baru', labelKey: 'visitor_walk_in', icon: Ticket },
    ],
  },
  direct('schedule', { to: '/security/jadwal', labelKey: 'my_schedule', icon: CalendarDays }),
];

export const NAV_BY_AREA: Record<NavArea, NavGroup[]> = {
  admin: ADMIN_NAV,
  warga: RESIDENT_NAV,
  security: SECURITY_NAV,
};

export interface ActiveNav {
  group: NavGroup;
  item: NavItem;
}

const matches = (item: NavItem, pathname: string): boolean => {
  if (item.exact || item.to === '/') return pathname === item.to;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
};

/** The most specific item for a path, so `/admin/tagihan/tarif` never also lights `/admin/tagihan`. */
export function findActiveNav(groups: NavGroup[], pathname: string): ActiveNav | null {
  let best: ActiveNav | null = null;
  for (const group of groups) {
    for (const item of group.items) {
      if (!matches(item, pathname)) continue;
      if (!best || item.to.length > best.item.to.length) best = { group, item };
    }
  }
  return best;
}
