import {
  Bell,
  BellRing,
  Camera,
  ChartColumn,
  CheckCheck,
  ClipboardList,
  Clock,
  FileText,
  FolderOpen,
  HandHeart,
  Lock,
  Megaphone,
  QrCode,
  Receipt,
  Smartphone,
  ShieldCheck,
  Store,
  UserPlus,
  Users,
  Vote,
  Wallet,
  type IconComponent,
} from '@/components/icons';

export { HIGHEST_PRICE, MAX_TIER_HOMES, PRICE_TIERS, STARTING_PRICE, tierMinHomes } from './pricing';

export const SHOWCASE_FEATURES = [
  { key: 'panic', icon: BellRing },
  { key: 'billing', icon: Receipt },
  { key: 'guest', icon: QrCode },
  { key: 'report', icon: ClipboardList },
  { key: 'vote', icon: Vote },
] as const satisfies readonly { key: string; icon: IconComponent }[];

export type ShowcaseKey = (typeof SHOWCASE_FEATURES)[number]['key'];

export const MORE_FEATURES = [
  { key: 'cash', icon: ChartColumn },
  { key: 'compliance', icon: CheckCheck },
  { key: 'announcements', icon: Megaphone },
  { key: 'push', icon: Bell },
  { key: 'approvals', icon: ShieldCheck },
  { key: 'cctv', icon: Camera },
  { key: 'shifts', icon: Clock },
  { key: 'documents', icon: FolderOpen },
  { key: 'installments', icon: Wallet },
  { key: 'onboarding', icon: UserPlus },
  { key: 'aiproof', icon: ShieldCheck },
  { key: 'assets', icon: Store },
] as const satisfies readonly { key: string; icon: IconComponent }[];

export const PAINS = ['whatsapp', 'excel', 'guestbook'] as const;
export const STEPS = ['step1', 'step2', 'step3'] as const;

export const SAFETY = [
  { key: 'identity', icon: Lock },
  { key: 'access', icon: Users },
  { key: 'finance', icon: FileText },
  { key: 'audit', icon: ShieldCheck },
  { key: 'platforms', icon: Smartphone },
  { key: 'support', icon: HandHeart },
] as const satisfies readonly { key: string; icon: IconComponent }[];

export const ROLES = ['warga', 'pengurus', 'security'] as const;
export type RoleKey = (typeof ROLES)[number];

export const FAQ_KEYS = ['price', 'grow', 'installments', 'who', 'accounts', 'privacy', 'finance', 'devices'] as const;

export const STATS = ['features', 'roles', 'platforms', 'price'] as const;

/** WhatsApp number for demo requests, digits only with country code (e.g. 6281234567890). Optional. */
export function salesWhatsappUrl(message: string): string | null {
  const raw = import.meta.env.VITE_SALES_WHATSAPP as string | undefined;
  const digits = (raw ?? '').replace(/\D/g, '');
  return digits.length >= 8 ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : null;
}

/** Sample data shown in the mock screens; not real residents or tariffs. */
export const SAMPLE_UNIT = 'Rumah C-12';
export const SAMPLE_IPL = 150_000;
