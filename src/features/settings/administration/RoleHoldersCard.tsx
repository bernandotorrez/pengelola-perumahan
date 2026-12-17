import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { estateRolesKey, listEstateRoles } from '@/features/rbac/api';
import { toAppError } from '@/lib/errors';
import { listRoleHolders, type RoleHolder } from './api';

const ROLE_ORDER = [
  'super_admin',
  'ketua_rw',
  'ketua_rt',
  'sekretaris',
  'bendahara',
  'koordinator_security',
  'security',
] as const;

/** "Who holds what": every staff role of the estate with the people who hold it, including via a custom role. */
export function RoleHoldersCard({ estateId }: { estateId: string }) {
  const { t } = useTranslation();
  const holders = useQuery({
    queryKey: ['staff-roles', estateId, 'holders'],
    enabled: Boolean(estateId),
    queryFn: () => listRoleHolders(estateId),
  });
  const customRoles = useQuery({
    queryKey: estateRolesKey(estateId),
    enabled: Boolean(estateId),
    queryFn: listEstateRoles,
  });
  const customName = (id: string) => customRoles.data?.find((role) => role.id === id)?.name ?? '';

  const byRole = (role: string): RoleHolder[] =>
    (holders.data ?? [])
      .filter((holder) => holder.role === role)
      .sort((a, b) => (a.rt ?? '').localeCompare(b.rt ?? '') || a.name.localeCompare(b.name));

  return (
    <Card role="region" aria-labelledby="role-holders-title">
      <CardHeader>
        <CardTitle id="role-holders-title">Siapa memegang peran apa</CardTitle>
        <p className="text-sm text-text-muted">
          Daftar orang untuk setiap peran di perumahan ini. Orang yang mendapat peran lewat peran kustom, misalnya Wakil Bendahara,
          ikut tampil di peran sistem yang dibawa peran itu, dengan keterangan asalnya.
        </p>
      </CardHeader>
      <CardContent>
        {holders.isPending ? <p role="status">{t('common.loading')}</p> : null}
        {holders.isError ? (
          <Alert
            variant="danger"
            action={
              <Button variant="outline" size="sm" onClick={() => void holders.refetch()}>
                {t('common.retry')}
              </Button>
            }
          >
            {t(toAppError(holders.error).messageKey, t('errors.unknown'))}
          </Alert>
        ) : null}
        {holders.isSuccess ? (
          <ul className="divide-y divide-divider">
            {ROLE_ORDER.map((role) => {
              const people = byRole(role);
              return (
                <li key={role} className="py-2.5">
                  <p className="font-semibold text-text">
                    {t(`enums.app_role.${role}`)}
                    <span className="ml-2 text-sm font-normal text-text-muted">{people.length} orang</span>
                  </p>
                  {people.length === 0 ? (
                    <p className="text-sm text-text-muted">Belum ada yang memegang peran ini.</p>
                  ) : (
                    <ul className="mt-1 flex flex-wrap gap-2">
                      {people.map((person) => (
                        <li
                          key={`${person.userId}-${person.rt ?? ''}`}
                          className="rounded-full bg-surface-subtle px-3 py-1 text-sm text-text"
                        >
                          {person.name || 'Tanpa nama'}
                          {person.rt ? ` · ${person.rt}` : ''}
                          {person.viaEstateRoleId && customName(person.viaEstateRoleId) ? (
                            <span className="text-text-muted"> · via {customName(person.viaEstateRoleId)}</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
