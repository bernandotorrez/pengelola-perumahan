import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { Lock } from '@/components/icons';
import type { PageDeny } from '@/components/layout/navigation';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import {
  fetchPageAccessOverrides,
  MAX_PAGE_DENIES,
  pageAccessKey,
  resetPageAccess,
  setPageAccess,
} from './api';
import { adminPageGroups, isDefaultAllowed, MATRIX_ROLES, type MatrixRole } from './pages';
import { StatusMessage } from './StatusMessage';

const TOGGLE_KEY = ['rbac', 'toggle-page'] as const;
const sameDeny = (a: PageDeny, b: PageDeny) => a.role === b.role && a.path === b.path;

type ResetTarget = MatrixRole | 'all';

/**
 * Menu access matrix: hide an admin page from a role (narrow-only, never grants), plus resets.
 * Only cells that are allowed by default can change; the rest stay disabled.
 */
export function PageAccessTab() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const estateId = useAuth().claims?.estate_id ?? '';
  const key = pageAccessKey(estateId);
  const [message, setMessage] = useState('');
  const [resetTarget, setResetTarget] = useState<ResetTarget | null>(null);
  const groups = adminPageGroups({ configurableOnly: true });

  const overrides = useQuery({
    queryKey: key,
    enabled: Boolean(estateId),
    queryFn: fetchPageAccessOverrides,
  });
  const denies = overrides.data ?? [];
  const isHidden = (role: MatrixRole, path: string) =>
    denies.some((deny) => sameDeny(deny, { role, path }));
  const hiddenCount = (role: MatrixRole) => denies.filter((deny) => deny.role === role).length;
  const roleName = (role: MatrixRole) => t(`enums.app_role.${role}`);

  const toggle = useMutation({
    mutationKey: TOGGLE_KEY,
    mutationFn: setPageAccess,
    onMutate: async ({ role, path, allowed }) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<PageDeny[]>(key);
      client.setQueryData<PageDeny[]>(key, (current = []) => {
        const rest = current.filter((deny) => !sameDeny(deny, { role, path }));
        return allowed ? rest : [...rest, { role, path }];
      });
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context) client.setQueryData(key, context.previous);
    },
    onSuccess: (_data, { role, path, allowed }) => {
      const row = groups.flatMap((group) => group.pages).find((page) => page.path === path);
      setMessage(
        t(allowed ? 'rbac.access.now_shown' : 'rbac.access.now_hidden', {
          role: t(`enums.app_role.${role}`),
          page: row ? t(`nav.menu.${row.labelKey}`) : path,
        }),
      );
    },
    onSettled: async () => {
      // Several quick toggles share one refetch: only the last one to settle reloads the truth.
      if (client.isMutating({ mutationKey: TOGGLE_KEY }) <= 1) {
        await client.invalidateQueries({ queryKey: key });
      }
    },
  });

  const reset = useMutation({
    mutationFn: (target: ResetTarget) => resetPageAccess(target === 'all' ? undefined : target),
    onSuccess: async (count) => {
      await client.invalidateQueries({ queryKey: key });
      setMessage(t('rbac.access.reset_done', { count }));
      setResetTarget(null);
    },
    onError: () => setResetTarget(null),
  });

  const failure = toggle.isError ? toggle.error : reset.isError ? reset.error : null;

  return (
    <div className="space-y-4">
      <Alert variant="warning" title={t('rbac.access.alert_title')}>
        {t('rbac.access.alert_body')}
      </Alert>
      <Alert variant="info" title={t('rbac.access.grant_title')}>
        {t('rbac.access.grant_body')}
      </Alert>
      <StatusMessage message={message} />
      {failure ? (
        <Alert variant="danger">{t(toAppError(failure).messageKey, t('errors.unknown'))}</Alert>
      ) : null}
      {overrides.isPending ? <p role="status">{t('common.loading')}</p> : null}
      {overrides.isError ? (
        <Alert
          variant="danger"
          title={t('rbac.load_failed')}
          action={
            <Button variant="outline" size="sm" onClick={() => void overrides.refetch()}>
              {t('common.retry')}
            </Button>
          }
        >
          {t(toAppError(overrides.error).messageKey, t('errors.unknown'))}
        </Alert>
      ) : null}

      {overrides.isSuccess ? (
        <>
          <DataPanel
            title={t('rbac.access.roles_title')}
            description={t('rbac.access.roles_description')}
            actions={
              <Button
                variant="outline"
                size="sm"
                disabled={denies.length === 0}
                onClick={() => {
                  reset.reset();
                  setResetTarget('all');
                }}
              >
                {t('rbac.access.reset_all')}
              </Button>
            }
          >
            <ul className="divide-y divide-divider">
              <li className="flex items-start gap-3 py-2.5">
                <Lock className="mt-0.5 size-5 shrink-0 text-text-muted" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-semibold text-text">{t('rbac.access.locked_title')}</p>
                  <p className="text-sm text-text-muted">{t('rbac.access.locked_body')}</p>
                </div>
              </li>
              {MATRIX_ROLES.map((role) => (
                <li key={role} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="font-semibold text-text">{roleName(role)}</p>
                    <p className="text-sm text-text-muted">
                      {hiddenCount(role) > 0
                        ? t('rbac.access.hidden_count', { count: hiddenCount(role) })
                        : t('rbac.access.none_hidden')}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={hiddenCount(role) === 0}
                    aria-label={t('rbac.access.reset_role_for', { role: roleName(role) })}
                    onClick={() => {
                      reset.reset();
                      setResetTarget(role);
                    }}
                  >
                    {t('rbac.access.reset_role')}
                  </Button>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-text-muted">
              {t('rbac.access.limit', { count: denies.length, max: MAX_PAGE_DENIES })}
            </p>
          </DataPanel>

          <section aria-labelledby="page-access-heading" className="space-y-3">
            <div>
              <h2 id="page-access-heading" className="text-lg font-bold text-text">
                {t('rbac.access.pages_title')}
              </h2>
              <p className="text-sm text-text-muted">{t('rbac.access.description')}</p>
              <p className="mt-1 text-sm text-text-muted">{t('rbac.access.legend')}</p>
            </div>
            {groups.map((group) => {
              const groupLabel = t(`nav.menu.${group.labelKey}`);
              return (
                <DataPanel key={group.id} title={groupLabel} headingLevel={3} flush>
                  <table
                    className="sp-table sp-table--stack"
                    aria-label={t('rbac.access.table_label', { group: groupLabel })}
                  >
                    <thead>
                      <tr>
                        <th scope="col">{t('rbac.access.col_page')}</th>
                        {MATRIX_ROLES.map((role) => (
                          <th key={role} scope="col" className="text-center">
                            {roleName(role)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {group.pages.map((page) => {
                        const pageName = t(`nav.menu.${page.labelKey}`);
                        return (
                          <tr key={page.path}>
                            <td data-label={t('rbac.access.col_page')}>
                              <span className="font-semibold text-text">{pageName}</span>
                            </td>
                            {MATRIX_ROLES.map((role) => (
                              <td key={role} data-label={roleName(role)}>
                                <div
                                  className="flex justify-center max-md:justify-end"
                                  title={
                                    isDefaultAllowed(page, role)
                                      ? undefined
                                      : t('rbac.access.cell_locked', { role: roleName(role), page: pageName })
                                  }
                                >
                                  <Checkbox
                                    aria-label={t('rbac.access.cell', {
                                      role: roleName(role),
                                      page: pageName,
                                    })}
                                    disabled={!isDefaultAllowed(page, role)}
                                    checked={
                                      isDefaultAllowed(page, role) && !isHidden(role, page.path)
                                    }
                                    onCheckedChange={(checked) =>
                                      toggle.mutate({
                                        role,
                                        path: page.path,
                                        allowed: checked === true,
                                      })
                                    }
                                  />
                                </div>
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </DataPanel>
              );
            })}
          </section>
        </>
      ) : null}

      <ConfirmDialog
        open={resetTarget !== null}
        onOpenChange={(open) => {
          if (!open && !reset.isPending) setResetTarget(null);
        }}
        title={
          resetTarget && resetTarget !== 'all'
            ? t('rbac.access.reset_role_title', { role: roleName(resetTarget) })
            : t('rbac.access.reset_all_title')
        }
        description={
          resetTarget && resetTarget !== 'all'
            ? t('rbac.access.reset_role_body', { role: roleName(resetTarget) })
            : t('rbac.access.reset_all_body')
        }
        confirmLabel={t('rbac.access.reset_confirm')}
        cancelLabel={t('common.cancel')}
        loading={reset.isPending}
        onConfirm={() => {
          if (resetTarget) reset.mutate(resetTarget);
        }}
      />
    </div>
  );
}
