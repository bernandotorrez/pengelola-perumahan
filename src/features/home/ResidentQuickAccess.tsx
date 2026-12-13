import { Link } from '@tanstack/react-router';
import {
  Bell,
  CalendarDays,
  Camera,
  CircleAlert,
  Package,
  Receipt,
  Store,
  Ticket,
  Vote,
  Wallet,
  type IconComponent,
} from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { canSeeItem, RESIDENT_NAV } from '@/components/layout/navigation';
import type { AppClaims } from '@/features/auth/types';

interface Tile {
  to: string;
  labelKey: string;
  Icon: IconComponent;
  /** Only shown when the account sees no regular tile (owner-only accounts). */
  fallback?: boolean;
}

const TILES: readonly Tile[] = [
  { to: '/tamu', labelKey: 'home.shortcut.guest', Icon: Ticket },
  { to: '/lapor', labelKey: 'home.shortcut.report', Icon: CircleAlert },
  { to: '/aset', labelKey: 'home.shortcut.borrow', Icon: Package },
  { to: '/voting', labelKey: 'home.shortcut.vote', Icon: Vote },
  { to: '/cctv', labelKey: 'home.shortcut.cctv', Icon: Camera },
  { to: '/umkm', labelKey: 'home.shortcut.business', Icon: Store },
  { to: '/kegiatan', labelKey: 'home.shortcut.events', Icon: CalendarDays },
  { to: '/kas', labelKey: 'home.shortcut.cash', Icon: Wallet },
  { to: '/tagihan', labelKey: 'residentHome.shortcut.bills', Icon: Receipt, fallback: true },
  { to: '/tagihan/riwayat', labelKey: 'residentHome.shortcut.history', Icon: Wallet, fallback: true },
  { to: '/notifikasi', labelKey: 'residentHome.shortcut.notifications', Icon: Bell, fallback: true },
];

const navItems = RESIDENT_NAV.flatMap((group) => group.items);

/** Tiles this account may open, using the same rule as the sidebar so none of them is a dead link. */
export function visibleTiles(claims: AppClaims | null | undefined): Tile[] {
  const allowed = TILES.filter((tile) => {
    const item = navItems.find((candidate) => candidate.to === tile.to);
    return item ? canSeeItem(item, 'warga', claims) : false;
  });
  const regular = allowed.filter((tile) => !tile.fallback);
  return regular.length ? regular : allowed;
}

export function ResidentQuickAccess({ claims }: { claims: AppClaims | null | undefined }) {
  const { t } = useTranslation();
  const tiles = visibleTiles(claims);
  if (!tiles.length) return null;

  return (
    <section aria-labelledby="home-shortcuts" className="space-y-3">
      <h2 id="home-shortcuts" className="text-lg font-bold">
        {t('home.shortcuts')}
      </h2>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map(({ to, labelKey, Icon }) => (
          <li key={to} className="min-w-0">
            <Link
              to={to}
              className="sp-focus group flex min-h-[72px] min-w-0 items-center gap-3 rounded-2xl border border-divider bg-surface p-3 text-base font-semibold break-words shadow-sm transition-colors hover:border-action/40 hover:bg-action-soft motion-reduce:transition-none"
            >
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-action-soft text-action transition-colors group-hover:bg-surface motion-reduce:transition-none">
                <Icon className="size-6" aria-hidden="true" />
              </span>
              <span className="min-w-0">{t(labelKey)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
