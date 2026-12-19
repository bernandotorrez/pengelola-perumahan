import {
  Ban,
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
  Trophy,
  Tv,
  User,
  UserCheck,
  UserPlus,
  Users,
  Vote,
  Wallet,
  Wrench,
  type IconComponent,
} from '@/components/icons';
import type { AppClaims, AppRole } from '@/features/auth/types';

export interface NavItem {
  /** Route path. */
  to: string;
  /** i18n key under `nav.menu`. */
  labelKey: string;
  icon: IconComponent;
  /** Only highlight on an exact path match (dashboards / home). */
  exact?: boolean;
  /** Roles allowed to see and open this item; empty/absent means everyone in the area. */
  roles?: readonly AppRole[];
  /** Needs a household (resident role); hidden for staff accounts without one. */
  residentOnly?: boolean;
}

export interface NavGroup {
  id: string;
  labelKey: string;
  icon: IconComponent;
  /** One item and `direct` renders the group as a plain link, no submenu. */
  items: NavItem[];
  direct?: boolean;
}

export type NavArea = 'warga' | 'admin' | 'security' | 'platform';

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
      { to: '/admin/tagihan/pengecualian', labelKey: 'exemptions', icon: Ban },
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
      { to: '/admin/warga/daftarkan', labelKey: 'resident_register', icon: UserPlus },
      { to: '/admin/statistik', labelKey: 'statistics', icon: ChartColumn },
    ],
  },
  {
    id: 'finance',
    labelKey: 'finance',
    icon: Wallet,
    items: [
      { to: '/admin/tagihan/verifikasi', labelKey: 'payment_verify', icon: UserCheck },
      { to: '/admin/persetujuan', labelKey: 'approvals', icon: ClipboardList },
      { to: '/admin/tagihan', labelKey: 'bills', icon: Receipt },
      { to: '/admin/tagihan/cicilan', labelKey: 'installments', icon: Wallet },
      { to: '/admin/tagihan/komponen', labelKey: 'component_report', icon: ChartColumn },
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
      { to: '/admin/klub', labelKey: 'clubs', icon: Trophy },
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
      { to: '/admin/pengaturan/persetujuan', labelKey: 'approval_matrix', icon: ShieldCheck },
      { to: '/admin/pengaturan/ai', labelKey: 'ai_check', icon: ShieldCheck },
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
      { to: '/klub', labelKey: 'clubs', icon: Trophy },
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
  // Opens the full-screen monitor meant for the TV in the guard post (outside this shell).
  direct('tv', { to: '/tv-satpam', labelKey: 'tv_screen', icon: Tv }),
  direct('maintenance', { to: '/security/perawatan', labelKey: 'report_problem', icon: Wrench }),
];

/** Platform console (D41): one group, no estate pages. Access is decided by the /platform route guard. */
export const PLATFORM_NAV: NavGroup[] = [
  direct('estates', { to: '/platform', labelKey: 'platform_estates', icon: Building2, exact: true }),
];

export const NAV_BY_AREA: Record<NavArea, NavGroup[]> = {
  admin: ADMIN_NAV,
  warga: RESIDENT_NAV,
  security: SECURITY_NAV,
  platform: PLATFORM_NAV,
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

const BOARD: readonly AppRole[] = [
  'super_admin',
  'ketua_rw',
  'ketua_rt',
  'bendahara',
  'sekretaris',
  'koordinator_security',
];

/**
 * Who may open each admin page. This is the single source for the sidebar, the breadcrumb
 * and the route guard (resolveGuard); the database (RLS/RPC) still enforces every action.
 */
export const ADMIN_ACCESS: Record<string, readonly AppRole[]> = {
  '/admin': BOARD,
  '/admin/warga': ['super_admin', 'ketua_rw', 'ketua_rt', 'sekretaris'],
  '/admin/struktur': BOARD,
  '/admin/tagihan/tarif': ['super_admin', 'bendahara'],
  '/admin/tagihan/pengecualian': ['super_admin', 'bendahara'],
  '/admin/tagihan/komponen': ['super_admin', 'bendahara', 'ketua_rw'],
  '/admin/tagihan/cicilan': ['super_admin', 'bendahara', 'ketua_rw', 'ketua_rt'],
  '/admin/iuran': ['super_admin', 'bendahara', 'ketua_rt'],
  '/admin/kas': ['super_admin', 'bendahara', 'ketua_rw', 'sekretaris'],
  '/admin/aset': ['super_admin', 'ketua_rw', 'ketua_rt', 'sekretaris'],
  '/admin/fasilitas': ['super_admin', 'ketua_rw', 'sekretaris'],
  '/admin/vendor': ['super_admin', 'ketua_rw', 'bendahara', 'sekretaris'],
  '/admin/warga/verifikasi': ['super_admin', 'ketua_rw', 'ketua_rt', 'sekretaris'],
  '/admin/warga/daftarkan': ['super_admin', 'ketua_rt'],
  '/admin/statistik': BOARD,
  '/admin/tagihan/verifikasi': ['super_admin', 'bendahara', 'ketua_rw'],
  '/admin/tagihan': ['super_admin', 'bendahara', 'ketua_rw', 'ketua_rt'],
  '/admin/kas/transaksi': ['super_admin', 'bendahara', 'ketua_rw', 'sekretaris'],
  '/admin/kas/laporan': ['super_admin', 'bendahara', 'ketua_rw', 'sekretaris'],
  '/admin/kepatuhan': ['super_admin', 'bendahara', 'ketua_rw', 'ketua_rt'],
  '/admin/security/jadwal': ['super_admin', 'ketua_rw', 'koordinator_security'],
  '/admin/tamu': ['super_admin', 'ketua_rw', 'ketua_rt', 'koordinator_security'],
  '/admin/panic': ['super_admin', 'ketua_rw', 'ketua_rt', 'koordinator_security'],
  '/admin/cctv': BOARD,
  '/admin/pengumuman': ['super_admin', 'ketua_rw', 'ketua_rt', 'sekretaris', 'koordinator_security'],
  '/admin/kegiatan': ['super_admin', 'ketua_rw', 'ketua_rt', 'sekretaris'],
  '/admin/klub': ['super_admin', 'ketua_rw', 'sekretaris'],
  '/admin/rapat': BOARD,
  '/admin/voting': ['super_admin', 'ketua_rw', 'ketua_rt', 'sekretaris'],
  '/admin/laporan': ['super_admin', 'ketua_rw', 'ketua_rt', 'sekretaris', 'koordinator_security'],
  '/admin/umkm': ['super_admin', 'ketua_rw', 'sekretaris'],
  '/admin/dokumen': BOARD,
  '/admin/maintenance': ['super_admin', 'ketua_rw', 'ketua_rt', 'bendahara', 'sekretaris'],
  '/admin/pengaturan': ['super_admin'],
  '/admin/pengaturan/peran': ['super_admin'],
  '/admin/pengaturan/ai': ['super_admin'],
  '/admin/pengaturan/persetujuan': ['super_admin', 'ketua_rw', 'bendahara', 'sekretaris'],
  '/admin/persetujuan': ['super_admin', 'ketua_rw', 'bendahara', 'sekretaris'],
  '/admin/audit': ['super_admin', 'ketua_rw'],
};

/** Warga-area pages that only make sense for someone who lives in a household. */
const RESIDENT_ONLY_PATHS = new Set([
  '/tagihan',
  '/tagihan/riwayat',
  '/kas',
  '/keluarga',
  '/tamu',
  '/lapor',
  '/aset',
  '/umkm',
  '/voting',
]);

/** What a non-resident owner may open (mirrors resolveGuard). */
const OWNER_PATHS = new Set(['/', '/tagihan', '/tagihan/riwayat', '/akun', '/notifikasi']);

for (const group of ADMIN_NAV) {
  for (const item of group.items) {
    const roles = ADMIN_ACCESS[item.to];
    if (roles) item.roles = roles;
  }
}
for (const group of RESIDENT_NAV) {
  for (const item of group.items) {
    if (RESIDENT_ONLY_PATHS.has(item.to)) item.residentOnly = true;
  }
}

const hasAny = (claims: AppClaims | null | undefined, roles: readonly AppRole[]): boolean =>
  Boolean(claims && roles.some((role) => claims.roles.includes(role)));

const isOwnerOnly = (claims: AppClaims): boolean =>
  claims.owned_unit_ids.length > 0 &&
  !hasAny(claims, ['warga', 'security', ...BOARD]);

/**
 * A page hidden from one role in one estate (D43). Narrow-only: it can remove a role from
 * `ADMIN_ACCESS[path]`, never add one. A UI/route restriction, not data protection.
 */
export interface PageDeny {
  role: AppRole;
  path: string;
}

/** Pages no deny can ever apply to, mirroring the backend (`rbac.protected_path`). */
export const PROTECTED_ADMIN_PATHS: readonly string[] = ['/admin', '/admin/pengaturan/peran'];

const isDenied = (denies: readonly PageDeny[] | undefined, role: AppRole, path: string): boolean =>
  Boolean(denies?.some((deny) => deny.role === role && deny.path === path)) &&
  !PROTECTED_ADMIN_PATHS.includes(path);

/**
 * Admin page rule: super_admin always passes; otherwise SOME held role must be in the default
 * `ADMIN_ACCESS[path]` and that (role, path) pair must not be denied by the estate.
 */
export function mayOpenAdminPath(
  claims: AppClaims | null | undefined,
  path: string,
  denies?: readonly PageDeny[],
): boolean {
  if (!claims) return false;
  if (claims.roles.includes('super_admin')) return true;
  const allowed = ADMIN_ACCESS[path];
  if (!allowed) return true;
  return allowed.some((role) => claims.roles.includes(role) && !isDenied(denies, role, path));
}

/** True when the account may see this menu item. `denies` are the estate's page denies (D43). */
export function canSeeItem(
  item: NavItem,
  area: NavArea,
  claims: AppClaims | null | undefined,
  denies?: readonly PageDeny[],
): boolean {
  // A platform admin has no estate role, so there is nothing to filter on; the route guard checks the account.
  if (area === 'platform') return true;
  if (!claims) return false;
  if (area === 'admin') {
    if (!item.roles) return true;
    return mayOpenAdminPath(claims, item.to, denies);
  }
  if (area === 'warga') {
    if (isOwnerOnly(claims)) return OWNER_PATHS.has(item.to);
    if (item.residentOnly) return hasAny(claims, ['warga']);
  }
  return true;
}

/** The menu for one account: items it cannot use are removed, and empty groups with them. */
export function filterNav(
  groups: NavGroup[],
  area: NavArea,
  claims: AppClaims | null | undefined,
  denies?: readonly PageDeny[],
): NavGroup[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => canSeeItem(item, area, claims, denies)),
    }))
    .filter((group) => group.items.length > 0);
}

/** Route-level check that mirrors the menu; unknown paths are left to the page itself. */
export function canAccessPath(
  area: NavArea,
  claims: AppClaims | null | undefined,
  pathname: string,
  denies?: readonly PageDeny[],
): boolean {
  const active = findActiveNav(NAV_BY_AREA[area], pathname);
  if (!active) return true;
  return canSeeItem(active.item, area, claims, denies);
}

const BOARD_ROLES: readonly string[] = [
  'super_admin',
  'ketua_rw',
  'ketua_rt',
  'bendahara',
  'sekretaris',
  'koordinator_security',
];

/**
 * Where an account lands when no destination was requested. Residents start at the resident home;
 * board members and security start in their own workspace instead of an empty household view.
 */
export function landingPathFor(roles: readonly string[]): string {
  if (roles.includes('warga')) return '/';
  if (roles.some((role) => BOARD_ROLES.includes(role))) return '/admin';
  if (roles.includes('security')) return '/security';
  return '/';
}

/** True for accounts that have a board workspace (used to explain an empty resident home). */
export function hasBoardWorkspace(roles: readonly string[]): boolean {
  return roles.some((role) => BOARD_ROLES.includes(role));
}
