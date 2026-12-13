import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { Pencil, Plus, ShieldCheck, Trash2, Users } from '@/components/icons';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import {
  deleteEstateRole,
  estateRolesKey,
  listEstateRoles,
  MAX_CUSTOM_ROLES,
  staffRolesKey,
  type EstateRole,
} from './api';
import { CustomRoleDialog } from './CustomRoleDialog';
import { HoldersDialog } from './HoldersDialog';
import { RoleChips } from './RoleChips';
import { StatusMessage } from './StatusMessage';

/** Per-estate custom roles: named bundles of system roles, their holders, and CRUD. */
export function CustomRolesTab() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const estateId = useAuth().claims?.estate_id ?? '';
  const [editing, setEditing] = useState<EstateRole | 'new' | null>(null);
  const [holdersId, setHoldersId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<EstateRole | null>(null);
  const [message, setMessage] = useState('');
  const createButton = useRef<HTMLButtonElement>(null);

  const roles = useQuery({
    queryKey: estateRolesKey(estateId),
    enabled: Boolean(estateId),
    queryFn: listEstateRoles,
  });
  const list = roles.data ?? [];
  const holdersRole = list.find((role) => role.id === holdersId) ?? null;

  const remove = useMutation({
    mutationFn: (role: EstateRole) => deleteEstateRole(role.id),
    onSuccess: async (_, role) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: estateRolesKey(estateId) }),
        client.invalidateQueries({ queryKey: staffRolesKey }),
      ]);
      setMessage(t('rbac.custom.deleted', { name: role.name }));
      setDeleting(null);
      // The deleted row had the focus; send it somewhere that still exists.
      createButton.current?.focus();
    },
    onError: () => setDeleting(null),
  });

  const createAction = (
    <Button
      ref={createButton}
      onClick={() => {
        setMessage('');
        setEditing('new');
      }}
    >
      <Plus className="size-4" aria-hidden="true" />
      {t('rbac.custom.create')}
    </Button>
  );

  return (
    <div className="space-y-4">
      <Alert variant="info" title={t('rbac.custom.info_title')}>
        {t('rbac.custom.info_body')}
      </Alert>
      <StatusMessage message={message} />
      {remove.isError ? (
        <Alert variant="danger">
          {t(toAppError(remove.error).messageKey, t('errors.unknown'))}
        </Alert>
      ) : null}

      {roles.isPending ? <p role="status">{t('common.loading')}</p> : null}
      {roles.isError ? (
        <Alert
          variant="danger"
          title={t('rbac.load_failed')}
          action={
            <Button variant="outline" size="sm" onClick={() => void roles.refetch()}>
              {t('common.retry')}
            </Button>
          }
        >
          {t(toAppError(roles.error).messageKey, t('errors.unknown'))}
        </Alert>
      ) : null}

      {roles.isSuccess && list.length === 0 ? (
        <EmptyState
          title={t('rbac.custom.empty_title')}
          description={t('rbac.custom.empty_description')}
          icon={<ShieldCheck aria-hidden="true" />}
          action={createAction}
        />
      ) : null}

      {roles.isSuccess && list.length > 0 ? (
        <DataPanel
          title={t('rbac.custom.title')}
          description={t('rbac.custom.description')}
          count={`${list.length}/${MAX_CUSTOM_ROLES}`}
          actions={createAction}
          flush
        >
          <div {...scrollRegionProps(t('rbac.custom.table_label'))}>
            <table className="sp-table sp-table--stack">
              <thead>
                <tr>
                  <th scope="col">{t('rbac.custom.col_name')}</th>
                  <th scope="col">{t('rbac.custom.col_bundle')}</th>
                  <th scope="col">{t('rbac.custom.col_holders')}</th>
                  <th scope="col">{t('rbac.custom.col_actions')}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((role) => (
                  <tr key={role.id}>
                    <td data-label={t('rbac.custom.col_name')}>
                      <div className="min-w-0 sm:text-left">
                        <p className="font-semibold text-text">{role.name}</p>
                        {role.description ? (
                          <p className="text-sm text-text-muted">{role.description}</p>
                        ) : null}
                      </div>
                    </td>
                    <td data-label={t('rbac.custom.col_bundle')}>
                      <RoleChips roles={role.baseRoles} />
                    </td>
                    <td data-label={t('rbac.custom.col_holders')} className="num">
                      {t('rbac.custom.holder_count', { count: role.holderCount })}
                    </td>
                    <td data-label="">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={t('rbac.custom.holders_for', { name: role.name })}
                          onClick={() => {
                            setMessage('');
                            setHoldersId(role.id);
                          }}
                        >
                          <Users className="size-4" aria-hidden="true" />
                          {t('rbac.custom.holders_action')}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={t('rbac.custom.edit_for', { name: role.name })}
                          onClick={() => {
                            setMessage('');
                            setEditing(role);
                          }}
                        >
                          <Pencil className="size-4" aria-hidden="true" />
                          {t('common.edit')}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={t('rbac.custom.delete_for', { name: role.name })}
                          onClick={() => {
                            remove.reset();
                            setMessage('');
                            setDeleting(role);
                          }}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                          {t('common.delete')}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DataPanel>
      ) : null}

      {editing ? (
        <CustomRoleDialog
          role={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={setMessage}
        />
      ) : null}
      {holdersRole ? (
        <HoldersDialog role={holdersRole} onClose={() => setHoldersId(null)} />
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setDeleting(null);
        }}
        title={t('rbac.custom.delete.title', { name: deleting?.name ?? '' })}
        description={
          deleting && deleting.holderCount > 0
            ? t('rbac.custom.delete.body_holders', { count: deleting.holderCount })
            : t('rbac.custom.delete.body_empty')
        }
        variant="destructive"
        confirmLabel={t('rbac.custom.delete.confirm')}
        cancelLabel={t('common.cancel')}
        loading={remove.isPending}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting);
        }}
      />
    </div>
  );
}
