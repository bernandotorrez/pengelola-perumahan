import { createEstateRole, listEstateRoles, type BundleRole } from '@/features/rbac/api';
import { getRoleLabels, setRoleLabels } from './api';

/** The name the head of a paguyuban goes by; it replaces "Ketua RW" for display. */
export const PAGUYUBAN_HEAD_NAME = 'Ketua Paguyuban';

/**
 * Typical board of a paguyuban. Each is a custom role: a name for the board position plus the system roles it
 * needs. A deputy carries the same system role as the officer, so the server treats them alike.
 */
export const PAGUYUBAN_ROLES: Array<{ name: string; description: string; baseRoles: BundleRole[] }> = [
  {
    name: 'Wakil Ketua Paguyuban',
    description: 'Mendampingi dan menggantikan Ketua Paguyuban. Hak aksesnya sama dengan Ketua.',
    baseRoles: ['ketua_rw'],
  },
  {
    name: 'Wakil Bendahara',
    description: 'Membantu Bendahara mengelola kas, tagihan, dan verifikasi pembayaran.',
    baseRoles: ['bendahara'],
  },
  {
    name: 'Wakil Sekretaris',
    description: 'Membantu Sekretaris mengelola data warga, pengumuman, kegiatan, dan dokumen.',
    baseRoles: ['sekretaris'],
  },
  {
    name: 'Seksi Keamanan',
    description: 'Mengawasi petugas security, jadwal jaga, dan kejadian darurat.',
    baseRoles: ['koordinator_security'],
  },
];

export interface StructureResult {
  renamed: boolean;
  created: number;
  skipped: number;
}

/**
 * Sets up the paguyuban board in one go: "Ketua RW" is shown as "Ketua Paguyuban" and the deputy and section roles
 * are created. Safe to run again: roles that exist (by name, ignoring case) are skipped, and a name the estate
 * already chose for the head role is kept.
 */
export async function applyPaguyubanStructure(): Promise<StructureResult> {
  const [existing, labels] = await Promise.all([listEstateRoles(), getRoleLabels()]);
  const taken = new Set(existing.map((r) => r.name.trim().toLowerCase()));

  let created = 0;
  let skipped = 0;
  for (const role of PAGUYUBAN_ROLES) {
    if (taken.has(role.name.toLowerCase())) {
      skipped += 1;
      continue;
    }
    await createEstateRole(role);
    created += 1;
  }

  // The head keeps its default name only if the estate never renamed it.
  const renamed = (labels.ketua_rw ?? 'Ketua RW') === 'Ketua RW';
  if (renamed) await setRoleLabels({ ketua_rw: PAGUYUBAN_HEAD_NAME });
  return { renamed, created, skipped };
}
