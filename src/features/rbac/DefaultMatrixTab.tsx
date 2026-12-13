import { useTranslation } from 'react-i18next';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { Check, Minus } from '@/components/icons';
import { adminPageGroups, DEFAULT_MATRIX_ROLES, isDefaultAllowed } from './pages';

/** The role defaults (D43 §3.5), derived from `ADMIN_ACCESS` and the i18n texts. Read-only. */
const ROLE_ROWS = [...DEFAULT_MATRIX_ROLES, 'security', 'warga'] as const;

export function DefaultMatrixTab() {
  const { t } = useTranslation();
  const groups = adminPageGroups({ configurableOnly: false });

  return (
    <div className="space-y-4">
      <DataPanel
        title={t('rbac.defaults.roles_title')}
        description={t('rbac.defaults.roles_description')}
        flush
      >
        <div {...scrollRegionProps(t('rbac.defaults.roles_table_label'))}>
          <table className="sp-table sp-table--stack">
            <thead>
              <tr>
                <th scope="col">{t('rbac.defaults.col_role')}</th>
                <th scope="col">{t('rbac.defaults.col_summary')}</th>
                <th scope="col">{t('rbac.defaults.col_manages')}</th>
              </tr>
            </thead>
            <tbody>
              {ROLE_ROWS.map((role) => (
                <tr key={role}>
                  <td data-label={t('rbac.defaults.col_role')}>
                    <span className="font-semibold text-text">{t(`enums.app_role.${role}`)}</span>
                  </td>
                  <td data-label={t('rbac.defaults.col_summary')}>
                    <span className="sm:text-left">{t(`rbac.role_info.${role}.summary`)}</span>
                  </td>
                  <td data-label={t('rbac.defaults.col_manages')}>
                    <span className="sm:text-left">{t(`rbac.role_info.${role}.manages`)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DataPanel>

      <section aria-labelledby="default-pages-heading" className="space-y-3">
        <div>
          <h2 id="default-pages-heading" className="text-lg font-bold text-text">
            {t('rbac.defaults.pages_title')}
          </h2>
          <p className="text-sm text-text-muted">{t('rbac.defaults.pages_description')}</p>
        </div>
        {groups.map((group) => {
          const groupLabel = t(`nav.menu.${group.labelKey}`);
          return (
            <DataPanel key={group.id} title={groupLabel} headingLevel={3} flush>
              <table
                className="sp-table sp-table--stack"
                aria-label={t('rbac.defaults.table_label', { group: groupLabel })}
              >
                <thead>
                  <tr>
                    <th scope="col">{t('rbac.access.col_page')}</th>
                    {DEFAULT_MATRIX_ROLES.map((role) => (
                      <th key={role} scope="col" className="text-center">
                        {t(`enums.app_role.${role}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {group.pages.map((page) => (
                    <tr key={page.path}>
                      <td data-label={t('rbac.access.col_page')}>
                        <span className="font-semibold text-text">
                          {t(`nav.menu.${page.labelKey}`)}
                        </span>
                      </td>
                      {DEFAULT_MATRIX_ROLES.map((role) => {
                        const allowed = isDefaultAllowed(page, role);
                        return (
                          <td key={role} data-label={t(`enums.app_role.${role}`)}>
                            <div className="flex justify-center max-md:justify-end">
                              {allowed ? (
                                <Check className="size-5 text-success-text" aria-hidden="true" />
                              ) : (
                                <Minus className="size-5 text-text-muted" aria-hidden="true" />
                              )}
                              <span className="sr-only">
                                {t(allowed ? 'rbac.defaults.allowed' : 'rbac.defaults.not_allowed')}
                              </span>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataPanel>
          );
        })}
      </section>
    </div>
  );
}
