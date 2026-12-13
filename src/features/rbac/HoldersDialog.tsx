import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAuth } from '@/features/auth/useAuth';
import { AccountPicker } from '@/features/settings/administration/AccountPicker';
import { listRoleScopes } from '@/features/settings/administration/api';
import { toAppError } from '@/lib/errors';
import {
  assignEstateRole,
  estateRolesKey,
  revokeEstateRole,
  staffRolesKey,
  type EstateRole,
  type RoleHolder,
} from './api';
import { RoleChips } from './RoleChips';
import { StatusMessage } from './StatusMessage';

/**
 * Holders of one custom role: list, revoke, and assign a new account (with an RT when the
 * bundle includes ketua_rt). `role` comes from the shared roles query, so the list updates live.
 */
export function HoldersDialog({ role, onClose }: { role: EstateRole; onClose: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { claims, session, refresh } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const needsRt = role.baseRoles.includes('ketua_rt');
  const [userId, setUserId] = useState('');
  const [userName, setUserName] = useState('');
  const [rtId, setRtId] = useState('');
  const [message, setMessage] = useState('');
  const [revoking, setRevoking] = useState<RoleHolder | null>(null);

  const rts = useQuery({
    queryKey: ['staff-roles', estateId, 'rt-scopes'],
    enabled: Boolean(estateId) && needsRt,
    queryFn: () => listRoleScopes(estateId),
  });

  const afterChange = async (targetId: string, text: string) => {
    await Promise.all([
      client.invalidateQueries({ queryKey: estateRolesKey(estateId) }),
      client.invalidateQueries({ queryKey: staffRolesKey }),
    ]);
    setMessage(text);
    if (targetId === session?.user.id) await refresh();
  };

  const assign = useMutation({
    mutationFn: () => assignEstateRole({ userId, roleId: role.id, rtId: needsRt ? rtId : undefined }),
    onSuccess: async () => {
      const name = userName;
      const target = userId;
      setUserId('');
      setUserName('');
      setRtId('');
      await afterChange(target, t('rbac.custom.holders.assigned', { user: name, role: role.name }));
    },
  });
  const revoke = useMutation({
    mutationFn: (holder: RoleHolder) => revokeEstateRole({ userId: holder.userId, roleId: role.id }),
    onSuccess: async (_, holder) => {
      setRevoking(null);
      await afterChange(
        holder.userId,
        t('rbac.custom.holders.revoked', { user: holder.fullName, role: role.name }),
      );
    },
    onError: () => setRevoking(null),
  });

  const failure = assign.isError ? assign.error : revoke.isError ? revoke.error : null;
  const rtLabel = (holder: RoleHolder): string =>
    holder.rtNumber === null ? '' : t('rbac.custom.holders.rt', { number: holder.rtNumber });

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !assign.isPending && !revoke.isPending) onClose();
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('rbac.custom.holders.title', { name: role.name })}</DialogTitle>
          <DialogDescription>{t('rbac.custom.holders.description')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <RoleChips roles={role.baseRoles} />
          <StatusMessage message={message} />
          {failure ? (
            <Alert variant="danger">{t(toAppError(failure).messageKey, t('errors.unknown'))}</Alert>
          ) : null}

          <section aria-label={t('rbac.custom.holders.list_label', { name: role.name })}>
            {role.holders.length === 0 ? (
              <p className="text-sm text-text-muted">{t('rbac.custom.holders.none')}</p>
            ) : (
              <ul className="divide-y divide-divider">
                {role.holders.map((holder) => (
                  <li
                    key={holder.userId}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <span className="min-w-0 font-medium text-text">
                      {holder.fullName}
                      {rtLabel(holder) ? (
                        <span className="font-normal text-text-muted"> · {rtLabel(holder)}</span>
                      ) : null}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={revoke.isPending}
                      aria-label={t('rbac.custom.holders.revoke_for', {
                        user: holder.fullName,
                        role: role.name,
                      })}
                      onClick={() => {
                        revoke.reset();
                        assign.reset();
                        setRevoking(holder);
                      }}
                    >
                      {t('rbac.custom.holders.revoke')}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <form
            className="space-y-3 border-t border-divider pt-4"
            onSubmit={(event) => {
              event.preventDefault();
              setMessage('');
              assign.mutate();
            }}
          >
            <h3 className="text-base font-bold text-text">{t('rbac.custom.holders.assign_title')}</h3>
            <AccountPicker
              estateId={estateId}
              value={userId}
              labels={{
                search: t('rbac.custom.holders.search'),
                account: t('rbac.custom.holders.account'),
                choose: t('rbac.custom.holders.choose_account'),
                none: t('rbac.custom.holders.no_account'),
              }}
              onChange={(next, name) => {
                setUserId(next);
                setUserName(name);
                assign.reset();
              }}
            />
            {needsRt ? (
              <FormField
                label={t('rbac.custom.holders.rt_label')}
                required
                hint={t('rbac.custom.holders.rt_note')}
              >
                <Select value={rtId} onValueChange={setRtId}>
                  <SelectTrigger aria-label={t('rbac.custom.holders.rt_label')}>
                    <SelectValue placeholder={t('rbac.custom.holders.choose_rt')} />
                  </SelectTrigger>
                  <SelectContent>
                    {(rts.data ?? []).map((rt) => (
                      <SelectItem key={rt.id} value={rt.id}>
                        {rt.name ?? t('roles.rt_name', { number: rt.number })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            ) : null}
            <Button
              type="submit"
              loading={assign.isPending}
              disabled={!userId || (needsRt && !rtId)}
            >
              {t('rbac.custom.holders.assign')}
            </Button>
          </form>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('rbac.custom.holders.close')}
          </Button>
        </DialogFooter>

        <ConfirmDialog
          open={revoking !== null}
          onOpenChange={(open) => {
            if (!open && !revoke.isPending) setRevoking(null);
          }}
          title={t('rbac.custom.holders.revoke_title', {
            user: revoking?.fullName ?? '',
            role: role.name,
          })}
          description={t('rbac.custom.holders.revoke_body', { user: revoking?.fullName ?? '' })}
          variant="destructive"
          confirmLabel={t('rbac.custom.holders.revoke_confirm')}
          cancelLabel={t('common.cancel')}
          loading={revoke.isPending}
          onConfirm={() => {
            if (revoking) revoke.mutate(revoking);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
