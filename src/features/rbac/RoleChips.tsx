import { useTranslation } from 'react-i18next';
import type { AppRoleValue } from './api';

/** The system roles of a bundle as text pills (never colour alone). */
export function RoleChips({ roles }: { roles: readonly AppRoleValue[] }) {
  const { t } = useTranslation();
  return (
    <ul className="flex flex-wrap gap-1.5">
      {roles.map((role) => (
        <li
          key={role}
          className="rounded-full bg-action-soft px-2.5 py-0.5 text-xs font-semibold text-action-soft-text"
        >
          {t(`enums.app_role.${role}`)}
        </li>
      ))}
    </ul>
  );
}
