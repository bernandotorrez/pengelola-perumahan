import { formatRupiah } from '@/lib/format';
import type { ApprovalRange, ApprovalSubject, ApproverRole } from './api';

export const SUBJECTS: Array<{ id: ApprovalSubject; title: string; hint: string; hasAmount: boolean }> = [
  { id: 'cash_expense', title: 'Pengeluaran kas', hint: 'Menurut nominal pengeluaran.', hasAmount: true },
  { id: 'bill_waiver', title: 'Pembebasan tagihan', hint: 'Menurut nominal tagihan yang dibebaskan.', hasAmount: true },
  { id: 'receipt_void', title: 'Pembatalan kuitansi', hint: 'Menurut nominal pembayaran pada kuitansi.', hasAmount: true },
  {
    id: 'levy_publish',
    title: 'Penerbitan iuran insidental',
    hint: 'Menurut total tagihan (nominal per rumah × jumlah rumah).',
    hasAmount: true,
  },
  {
    id: 'asset_loan',
    title: 'Peminjaman aset',
    hint: 'Satu aturan untuk semua pinjaman. Tanpa aturan, aset yang bertanda "perlu persetujuan" diputuskan pengelolanya.',
    hasAmount: false,
  },
];

export const ROLE_LABEL: Record<ApproverRole, string> = {
  ketua_rw: 'Ketua RW',
  sekretaris: 'Sekretaris',
  bendahara: 'Bendahara',
  super_admin: 'Super Admin',
};
export const APPROVER_ROLES = Object.keys(ROLE_LABEL) as ApproverRole[];

/** Loans are decided on the asset loan screen, which the treasurer cannot open. */
export function rolesFor(subject: ApprovalSubject): ApproverRole[] {
  return subject === 'asset_loan' ? APPROVER_ROLES.filter((r) => r !== 'bendahara') : APPROVER_ROLES;
}

/** "Rp 0 – Rp 1.999.999: tanpa persetujuan" / "mulai Rp 10.000.000: Ketua RW, lalu Super Admin". */
export function describeRange(range: ApprovalRange, hasAmount: boolean): string {
  const who =
    range.levels.length === 0
      ? 'tanpa persetujuan'
      : `disetujui ${range.levels.map((r) => ROLE_LABEL[r]).join(', lalu ')}`;
  if (!hasAmount) return who.charAt(0).toUpperCase() + who.slice(1);
  const span =
    range.amount_to === null
      ? `Mulai ${formatRupiah(range.amount_from)}`
      : `${formatRupiah(range.amount_from)} – ${formatRupiah(range.amount_to)}`;
  return `${span}: ${who}`;
}

/** A draft row: the upper bound is edited, the lower bound follows from the row above. */
export interface DraftRange {
  to: number | null;
  levels: ApproverRole[];
}

export function toDraft(ranges: ApprovalRange[]): DraftRange[] {
  return ranges.map((r) => ({ to: r.amount_to, levels: [...r.levels] }));
}

export function toRanges(draft: DraftRange[]): ApprovalRange[] {
  let from = 0;
  return draft.map((row, i) => {
    const isLast = i === draft.length - 1;
    const range: ApprovalRange = { amount_from: from, amount_to: isLast ? null : row.to, levels: row.levels };
    from = (row.to ?? from) + 1;
    return range;
  });
}

/** Whether every row but the last has an upper bound above its lower bound. */
export function draftIsValid(draft: DraftRange[]): boolean {
  let from = 0;
  for (let i = 0; i < draft.length - 1; i += 1) {
    const to = draft[i]?.to;
    if (to === null || to === undefined || to < from) return false;
    from = to + 1;
  }
  return draft.length > 0;
}
