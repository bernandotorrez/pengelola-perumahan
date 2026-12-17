import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Package, QrCode, UserPlus } from '@/components/icons';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/useAuth';
import { ActionGrid, ActionTile } from '@/features/security-attendance/SecurityActions';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { hasRole } from '@/lib/permissions';
import { checkOutVisitor, listInsideVisitors } from './visitorGateApi';
import { VisitorRequestsPanel } from './VisitorRequestsPanel';
import { VisitorHistory } from './VisitorHistory';

export function InsideVisitorsPage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const queryClient = useQueryClient();
  const canRecord = hasRole(claims, 'security');
  const visitors = useQuery({
    queryKey: ['visitors-inside', estateId, session?.user.id],
    enabled: Boolean(estateId),
    queryFn: listInsideVisitors,
    refetchInterval: 5_000,
    refetchIntervalInBackground: true,
  });
  const leave = useMutation({
    mutationFn: checkOutVisitor,
    onSuccess: () => {
      void visitors.refetch();
      void queryClient.invalidateQueries({ queryKey: ['visitor-history', estateId] });
    },
  });
  const error = leave.error ?? visitors.error;

  return (
    <div className="space-y-4">
      <PageHeader title={t('visitor_gate.inside')} backTo="/security" />
      {canRecord && (
        <div className="space-y-3">
          <ActionTile to="/security/scan" icon={QrCode} primary>
            {t('visitor_gate.scan')}
          </ActionTile>
          <ActionGrid>
            <ActionTile to="/security/tamu/baru" icon={UserPlus}>
              {t('visitor_walk_in.new')}
            </ActionTile>
            <ActionTile to="/security/tamu/baru" search={{ mode: 'kurir' }} icon={Package}>
              {t('visitor_walk_in.quick_title')}
            </ActionTile>
          </ActionGrid>
        </div>
      )}
      <VisitorRequestsPanel viewer="security" />
      {leave.isSuccess && <p role="status">{t('visitor_gate.out_recorded')}</p>}
      {error && <Alert variant="danger">{t(toAppError(error).messageKey)}</Alert>}
      {visitors.isPending && <p role="status">{t('common.loading')}</p>}
      {visitors.data?.length === 0 && <p>{t('visitor_gate.none_inside')}</p>}
      <ul className="divide-y divide-divider" aria-label={t('visitor_gate.inside')}>
        {visitors.data?.map((guest) => (
          <li key={guest.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div>
              <p className="break-words font-semibold">{guest.visitor_name || t('visitor_gate.unnamed')}</p>
              <p className="text-sm">{guest.unit_label} · {formatDateTime(guest.check_in_at)}</p>
              {guest.overdue && <p className="text-sm">{t('visitor_gate.overdue')}</p>}
            </div>
            {canRecord && <Button className="min-h-14" variant="outline" disabled={leave.isPending}
              onClick={() => leave.mutate(guest.id)}>
              {t('visitor_gate.check_out')}
            </Button>}
          </li>
        ))}
      </ul>
      <VisitorHistory />
    </div>
  );
}
