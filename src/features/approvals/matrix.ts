import { formatRupiah } from '@/lib/format';
import type { EstateRole } from '@/features/rbac/api';
import type { ApprovalRange, ApprovalRangeInput, ApprovalSubject, ApproverRole } from './api';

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

/**
 * System roles the matrix offers as approvers; the estate's own names for them come from the role labels. Admin Sistem
 * is not offered: it is the one who sets the rules, not a position on the board. (A rule saved earlier that still names
 * it stays visible and can be removed, see SubjectCard.)
 */
export const APPROVER_ROLES: ApproverRole[] = ['ketua_rw', 'sekretaris', 'bendahara'];

/** Loans are decided on the asset loan screen, which the treasurer cannot open. */
export function rolesFor(subject: ApprovalSubject): ApproverRole[] {
  return subject === 'asset_loan' ? APPROVER_ROLES.filter((r) => r !== 'bendahara') : APPROVER_ROLES;
}

/** A custom role can approve only if its bundle holds a role that opens the screens involved. */
export function customRoleCanApprove(subject: ApprovalSubject, role: Pick<EstateRole, 'baseRoles'>): boolean {
  const needed: string[] = subject === 'asset_loan' ? ['ketua_rw', 'sekretaris'] : ['ketua_rw', 'sekretaris', 'bendahara'];
  return role.baseRoles.some((r) => needed.includes(r));
}

export interface ApproverOption {
  ref: string;
  name: string;
}

export function approverOptions(
  subject: ApprovalSubject,
  roleName: (role: ApproverRole) => string,
  customRoles: EstateRole[],
): ApproverOption[] {
  return [
    ...rolesFor(subject).map((role) => ({ ref: role, name: roleName(role) })),
    ...customRoles
      .filter((r) => customRoleCanApprove(subject, r))
      .map((r) => ({ ref: `custom:${r.id}`, name: r.name })),
  ];
}

/** "Rp 0 – Rp 1.999.999: tanpa persetujuan" / "Mulai Rp 10.000.000: disetujui Ketua Paguyuban atau Wakil, lalu Admin Sistem". */
export function describeRange(
  range: { amount_from: number; amount_to: number | null; levels: string[][] },
  hasAmount: boolean,
  nameOf: (ref: string) => string,
): string {
  const who =
    range.levels.length === 0
      ? 'tanpa persetujuan'
      : `disetujui ${range.levels.map((refs) => refs.map(nameOf).join(' atau ')).join(', lalu ')}`;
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
  levels: string[][];
}

export function toDraft(ranges: ApprovalRange[]): DraftRange[] {
  return ranges.map((r) => ({ to: r.amount_to, levels: r.levels.map((refs) => refs.map((a) => a.ref)) }));
}

export function toRanges(draft: DraftRange[]): ApprovalRangeInput[] {
  let from = 0;
  return draft.map((row, i) => {
    const isLast = i === draft.length - 1;
    const range: ApprovalRangeInput = {
      amount_from: from,
      amount_to: isLast ? null : row.to,
      levels: row.levels.filter((refs) => refs.length > 0),
    };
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
