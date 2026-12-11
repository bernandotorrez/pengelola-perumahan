import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { answerSwap, listSwapRequests } from './api';

export function ShiftSwapRequests({ coordinator = false }: { coordinator?: boolean }) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const userId = session?.user.id ?? '';
  const queryClient = useQueryClient();
  const requests = useQuery({
    queryKey: ['security-swaps', estateId, userId],
    queryFn: listSwapRequests,
    enabled: Boolean(estateId && userId),
  });
  const decision = useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) => answerSwap(coordinator, id, approve),
    onSuccess: () => {
      void requests.refetch();
      void queryClient.invalidateQueries({ queryKey: ['security-roster', estateId] });
      void queryClient.invalidateQueries({ queryKey: ['attendance-shifts', estateId] });
    },
  });
  const error = requests.error ?? decision.error;

  return (
    <Card className="space-y-3">
      <h2 className="font-bold">{t('security_attendance.swaps')}</h2>
      {requests.isPending && <p role="status">{t('securitySchedule.loading')}</p>}
      {error && <Alert variant="danger">{t(toAppError(error).messageKey)}</Alert>}
      {requests.data?.length === 0 && <p>{t('security_attendance.no_swaps')}</p>}
      {requests.data?.map((request) => {
        const canDecide = coordinator
          ? request.status === 'pending_coordinator'
          : request.status === 'pending_peer' && request.target_user_id === userId;
        return (
          <div key={request.id} className="space-y-2 border-t border-divider pt-3">
            <p className="font-semibold">{t('security_attendance.swap_names', {
              requester: request.requester_name, target: request.target_name,
            })}</p>
            <p className="text-sm">{formatDateTime(request.shift_start_at)}
              {request.target_shift_start_at && ` ↔ ${formatDateTime(request.target_shift_start_at)}`}
            </p>
            {request.reason && <p className="break-words text-sm">{request.reason}</p>}
            <p className="text-sm text-text-muted">{t(`security_attendance.swap_status.${request.status}`)}</p>
            {canDecide && (
              <div className="flex flex-wrap gap-2">
                <Button className="min-h-14" disabled={decision.isPending}
                  onClick={() => decision.mutate({ id: request.id, approve: true })}>
                  {t('security_attendance.approve')}
                </Button>
                <Button className="min-h-14" variant="outline" disabled={decision.isPending}
                  onClick={() => decision.mutate({ id: request.id, approve: false })}>
                  {t('security_attendance.reject')}
                </Button>
              </div>
            )}
          </div>
        );
      })}
    </Card>
  );
}
