import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { completeAction, listMyMeetingActions } from './api';
import { formatDueDate } from './MeetingManagement';

export function MyMeetingActions() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const client = useQueryClient();
  const key = ['my-meeting-actions', claims?.estate_id, session?.user.id, claims?.claims_version];
  const items = useQuery({
    queryKey: key,
    queryFn: listMyMeetingActions,
    enabled: Boolean(claims?.estate_id && session?.user.id),
  });
  const complete = useMutation({
    mutationFn: completeAction,
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });
  if (!items.data?.length) return null;
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">{t('meetings.my_actions')}</h2>
      <ul className="divide-y divide-divider">
        {items.data.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <p className="wrap-anywhere font-semibold">{item.title}</p>
              {item.due_date && (
                <p className="text-sm text-text-muted">
                  <time dateTime={item.due_date}>{formatDueDate(item.due_date)}</time>
                </p>
              )}
            </div>
            <Button
              variant="outline"
              aria-label={t('meetings.complete_named', { title: item.title })}
              disabled={complete.isPending}
              onClick={() => complete.mutate(item.id)}
            >
              {t('meetings.mark_done')}
            </Button>
          </li>
        ))}
      </ul>
      {complete.isError && <Alert variant="danger" title={t('meetings.save_error')} />}
    </Card>
  );
}
