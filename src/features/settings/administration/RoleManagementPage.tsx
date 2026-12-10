import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeferredValue, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { normalizePhone } from '@/lib/phone';
import {
  inviteStaff,
  listEstateProfiles,
  listRoleScopes,
  listStaffRoles,
  staffRoles,
  updateRole,
  type RoleScope,
} from './api';

const defaultScope: RoleScope = { role: 'security', rtId: '' };
type RtOptions = Awaited<ReturnType<typeof listRoleScopes>>;

export function RoleManagementPage() {
  const { t } = useTranslation();
  const { claims, session, refresh } = useAuth();
  const client = useQueryClient();
  const estateId = claims?.estate_id ?? '';
  const [search, setSearch] = useState('');
  const searchTerm = useDeferredValue(search);
  const [userId, setUserId] = useState('');
  const [scope, setScope] = useState(defaultScope);
  const [revoke, setRevoke] = useState<RoleScope | null>(null);
  const rts = useQuery({
    queryKey: ['staff-roles', estateId, 'rt-scopes'],
    enabled: Boolean(estateId),
    queryFn: () => listRoleScopes(estateId),
  });
  const profiles = useQuery({
    queryKey: ['staff-roles', estateId, 'profiles', searchTerm],
    enabled: Boolean(estateId),
    queryFn: () => listEstateProfiles(estateId, searchTerm),
  });
  const assignments = useQuery({
    queryKey: ['staff-roles', estateId, 'assignments', userId],
    enabled: Boolean(estateId && userId),
    queryFn: () => listStaffRoles(estateId, userId),
  });
  const change = useMutation({
    mutationFn: ({
      action,
      target,
      role,
    }: {
      action: 'grant' | 'revoke';
      target: string;
      role: RoleScope;
    }) => updateRole(action, target, role),
    onSuccess: async (_, { target, action }) => {
      await client.invalidateQueries({
        queryKey: ['staff-roles', estateId, 'assignments', target],
      });
      toast.success(t(action === 'grant' ? 'roles.granted' : 'roles.revoked'));
      setRevoke(null);
      if (target === session?.user.id) await refresh();
    },
    onError: () => setRevoke(null),
  });

  return (
    <div className="space-y-4">
      <PageHeader title={t('roles.title')} backTo="/admin/pengaturan" />
      {rts.isError && (
        <Button variant="outline" onClick={() => void rts.refetch()}>
          {t('roles.reload_rts')}
        </Button>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card role="region" aria-labelledby="roles-existing">
          <CardHeader>
            <CardTitle id="roles-existing">{t('roles.existing')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FormField label={t('roles.find_account')}>
              <Input
                name="account_search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setUserId('');
                  change.reset();
                }}
              />
            </FormField>
            {profiles.isPending ? (
              <p role="status">{t('common.loading')}</p>
            ) : profiles.isError ? (
              <Button variant="outline" onClick={() => void profiles.refetch()}>
                {t('common.retry')}
              </Button>
            ) : profiles.data?.length ? (
              <FormField label={t('roles.account')}>
                <Select
                  value={userId}
                  onValueChange={(value) => {
                    setUserId(value);
                    change.reset();
                  }}
                >
                  <SelectTrigger aria-label={t('roles.account')}>
                    <SelectValue placeholder={t('roles.choose_account')} />
                  </SelectTrigger>
                  <SelectContent>
                    {profiles.data.map((profile) => (
                      <SelectItem key={profile.id} value={profile.id}>
                        {profile.full_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
            ) : (
              <p>{t('roles.no_account')}</p>
            )}
            {change.isError && (
              <Alert
                variant="danger"
                title={t(toAppError(change.error).messageKey, t('errors.unknown'))}
              />
            )}
            {userId && (
              <>
                {assignments.isPending ? (
                  <p role="status">{t('common.loading')}</p>
                ) : assignments.isError ? (
                  <Button variant="outline" onClick={() => void assignments.refetch()}>
                    {t('roles.reload_roles')}
                  </Button>
                ) : assignments.data?.length ? (
                  <ul className="divide-y divide-divider">
                    {assignments.data.map((entry) => {
                      const label = t(`enums.app_role.${entry.role}`);
                      const rt =
                        entry.rts &&
                        (entry.rts.name ?? t('roles.rt_name', { number: entry.rts.number }));
                      return (
                        <li
                          key={entry.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2"
                        >
                          <span>
                            {label}
                            {rt && ` · ${rt}`}
                          </span>
                          <Button
                            variant="outline"
                            disabled={change.isPending}
                            aria-label={t('roles.revoke_label', {
                              role: rt ? `${label} · ${rt}` : label,
                            })}
                            onClick={() => {
                              change.reset();
                              setRevoke({ role: entry.role, rtId: entry.rt_id ?? '' });
                            }}
                          >
                            {t('roles.revoke')}
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p>{t('roles.no_roles')}</p>
                )}
                <form
                  className="space-y-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    change.mutate({ action: 'grant', target: userId, role: scope });
                  }}
                >
                  <RoleFields scope={scope} onChange={setScope} rts={rts.data ?? []} />
                  <Button
                    type="submit"
                    disabled={scope.role === 'ketua_rt' && !scope.rtId}
                    loading={change.isPending}
                  >
                    {t('roles.grant')}
                  </Button>
                </form>
              </>
            )}
          </CardContent>
        </Card>
        <StaffInviteForm estateId={estateId} rts={rts.data ?? []} />
      </div>
      <ConfirmDialog
        open={Boolean(revoke)}
        onOpenChange={(open) => {
          if (!open && !change.isPending) setRevoke(null);
        }}
        title={t('roles.revoke')}
        description={t('roles.revoke_confirm', {
          role: revoke ? t(`enums.app_role.${revoke.role}`) : '',
        })}
        variant="destructive"
        confirmLabel={t('roles.revoke')}
        loading={change.isPending}
        onConfirm={() => {
          if (revoke) change.mutate({ action: 'revoke', target: userId, role: revoke });
        }}
      />
    </div>
  );
}

function RoleFields({
  scope,
  onChange,
  rts,
}: {
  scope: RoleScope;
  onChange: (scope: RoleScope) => void;
  rts: RtOptions;
}) {
  const { t } = useTranslation();
  return (
    <>
      <FormField label={t('roles.role')} required>
        <Select
          value={scope.role}
          onValueChange={(value) => {
            const role = staffRoles.find((candidate) => candidate === value);
            if (role) onChange({ role, rtId: '' });
          }}
        >
          <SelectTrigger aria-label={t('roles.role')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {staffRoles.map((role) => (
              <SelectItem key={role} value={role}>
                {t(`enums.app_role.${role}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      {scope.role === 'ketua_rt' && (
        <FormField label={t('roles.rt')} required>
          <Select value={scope.rtId} onValueChange={(rtId) => onChange({ ...scope, rtId })}>
            <SelectTrigger aria-label={t('roles.rt')}>
              <SelectValue placeholder={t('roles.choose_rt')} />
            </SelectTrigger>
            <SelectContent>
              {rts.map((rt) => (
                <SelectItem key={rt.id} value={rt.id}>
                  {rt.name ?? t('roles.rt_name', { number: rt.number })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      )}
    </>
  );
}

function StaffInviteForm({ estateId, rts }: { estateId: string; rts: RtOptions }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [scope, setScope] = useState(defaultScope);
  const [invalidPhone, setInvalidPhone] = useState(false);
  const send = useMutation({
    mutationFn: inviteStaff,
    onSuccess: async () => {
      setEmail('');
      setName('');
      setPhone('');
      setScope(defaultScope);
      await client.invalidateQueries({ queryKey: ['staff-roles', estateId, 'profiles'] });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedPhone = normalizePhone(phone);
    const phoneError =
      Boolean(phone.trim()) && (!normalizedPhone || !/^\+?[\d\s()-]+$/.test(phone.trim()));
    setInvalidPhone(phoneError);
    if (!phoneError)
      send.mutate({ email: email.trim(), name: name.trim(), phone: normalizedPhone, scope });
  }

  return (
    <Card role="region" aria-labelledby="staff-invite-heading">
      <CardHeader>
        <CardTitle id="staff-invite-heading">{t('roles.invite_staff')}</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          {send.isError && (
            <Alert
              variant="danger"
              title={t(toAppError(send.error).messageKey, t('roles.invite_failed'))}
            />
          )}
          {send.isSuccess && <p role="status">{t('roles.invite_sent')}</p>}
          <FormField label={t('auth.email')} required>
            <Input
              type="email"
              name="staff_email"
              autoComplete="email"
              value={email}
              required
              maxLength={254}
              onChange={(event) => setEmail(event.target.value)}
            />
          </FormField>
          <FormField label={t('auth.full_name')} required>
            <Input
              name="staff_name"
              autoComplete="name"
              value={name}
              required
              minLength={2}
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
            />
          </FormField>
          <FormField
            label={`${t('account.phone')} ${t('common.optional')}`}
            error={invalidPhone ? t('account.invalidPhone') : undefined}
          >
            <Input
              type="tel"
              name="staff_phone"
              autoComplete="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </FormField>
          <RoleFields scope={scope} onChange={setScope} rts={rts} />
          <Button
            type="submit"
            loading={send.isPending}
            disabled={scope.role === 'ketua_rt' && !scope.rtId}
          >
            {t('roles.send_invitation')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
