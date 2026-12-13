import {
  ADMIN_ACCESS,
  ADMIN_NAV,
  PROTECTED_ADMIN_PATHS,
} from '@/components/layout/navigation';
import type { AppRole } from '@/features/auth/types';
import type { AppRoleValue } from './api';

/** Roles whose page access an Admin Sistem can narrow (super_admin always keeps everything). */
export const MATRIX_ROLES = [
  'ketua_rw',
  'ketua_rt',
  'bendahara',
  'sekretaris',
  'koordinator_security',
] as const satisfies readonly AppRoleValue[];
export type MatrixRole = (typeof MATRIX_ROLES)[number];

/** Roles shown in the read-only default matrix: the board roles plus the always-full super_admin. */
export const DEFAULT_MATRIX_ROLES = ['super_admin', ...MATRIX_ROLES] as const;

export interface AdminPageRow {
  path: string;
  /** i18n key under `nav.menu`. */
  labelKey: string;
  roles: readonly AppRole[];
}

export interface AdminPageGroup {
  id: string;
  labelKey: string;
  pages: AdminPageRow[];
}

/** Admin pages grouped like the sidebar, optionally dropping rows a role-level setting can never change. */
export function adminPageGroups({ configurableOnly }: { configurableOnly: boolean }): AdminPageGroup[] {
  return ADMIN_NAV.map((group) => ({
    id: group.id,
    labelKey: group.labelKey,
    pages: group.items.flatMap((item): AdminPageRow[] => {
      const roles = ADMIN_ACCESS[item.to] ?? [];
      if (configurableOnly) {
        if (PROTECTED_ADMIN_PATHS.includes(item.to)) return [];
        if (!MATRIX_ROLES.some((role) => roles.includes(role))) return [];
      }
      return [{ path: item.to, labelKey: item.labelKey, roles }];
    }),
  })).filter((group) => group.pages.length > 0);
}

export const isDefaultAllowed = (row: AdminPageRow, role: AppRole): boolean =>
  row.roles.includes(role);
