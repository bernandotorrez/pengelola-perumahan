import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Store } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Textarea } from '@/components/ui/textarea';
import { listBusinessesForReview, moderateBusiness } from './api';
import { BusinessDetails } from './BusinessDetails';
import { BusinessDialog } from './BusinessDialog';
import { businessQueryKey, useBusinessScope } from './queries';

type Decision = 'active' | 'rejected';

export function AdminBusinessesPage() {
  const { t } = useTranslation();
  const { estateId, ownerId, queryKey } = useBusinessScope();
  const client = useQueryClient();
  const [selectedId, setSelectedId] = useState('');
  const [decision, setDecision] = useState<Decision | null>(null);
  const [reason, setReason] = useState('');
  const trigger = useRef<HTMLElement | null>(null);

  const queue = useQuery({
    queryKey: [...queryKey, estateId, ownerId, 'review'],
    enabled: Boolean(estateId && ownerId),
    queryFn: () => listBusinessesForReview(estateId),
  });
  const selected = queue.data?.find(({ id }) => id === selectedId) ?? queue.data?.[0];
  const review = useMutation({
    mutationFn: ({ id, status, note }: { id: string; status: Decision; note: string }) =>
      moderateBusiness(id, status, note || undefined),
    onSuccess: async (_, { status }) => {
      setDecision(null);
      await client.invalidateQueries({ queryKey: businessQueryKey });
      toast.success(t(status === 'active' ? 'umkm.approved' : 'umkm.rejected'));
    },
  });

  function open(nextDecision: Decision, button: HTMLButtonElement) {
    trigger.current = button;
    setReason('');
    review.reset();
    setDecision(nextDecision);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decision || !selected || review.isPending || (decision === 'rejected' && !reason.trim()))
      return;
    review.mutate({ id: selected.id, status: decision, note: reason.trim() });
  }

  return (
    <div className="space-y-4 [overflow-wrap:anywhere]">
      <PageHeader title={t('umkm.moderation')} />
      {queue.isPending ? (
        <p role="status">{t('common.loading')}</p>
      ) : queue.isError ? (
        <Alert
          variant="danger"
          title={t('umkm.load_failed')}
          action={
            <Button variant="outline" onClick={() => void queue.refetch()}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : !selected ? (
        <EmptyState title={t('umkm.no_reviews')} icon={<Store aria-hidden="true" />} />
      ) : (
        <>
          <FormField label={t('umkm.review_queue')}>
            <select
              value={selected.id}
              onChange={(event) => setSelectedId(event.target.value)}
              disabled={review.isPending}
              className="focus-ring min-h-[44px] w-full rounded-[10px] border border-border-control bg-surface px-3 py-2 sm:w-auto sm:max-w-full"
            >
              {queue.data.map((business) => (
                <option value={business.id} key={business.id}>
                  {business.name}
                </option>
              ))}
            </select>
          </FormField>
          <h2 className="break-words text-lg font-bold">{selected.name}</h2>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={review.isPending}
              onClick={(event) => open('active', event.currentTarget)}
            >
              {t('umkm.approve')}
            </Button>
            <Button
              variant="outline"
              disabled={review.isPending}
              onClick={(event) => open('rejected', event.currentTarget)}
            >
              {t('umkm.reject')}
            </Button>
          </div>
          <BusinessDetails business={selected} />
        </>
      )}
      {decision && selected && (
        <BusinessDialog
          title={t(decision === 'active' ? 'umkm.approve' : 'umkm.reject')}
          description={t(decision === 'active' ? 'umkm.approve_help' : 'umkm.reject_help', {
            name: selected.name,
          })}
          pending={review.isPending}
          trigger={trigger}
          onClose={() => setDecision(null)}
        >
          <form onSubmit={submit} className="space-y-4">
            {review.isError && <Alert variant="danger" title={t('umkm.save_failed')} />}
            {decision === 'rejected' && (
              <FormField label={t('umkm.rejection_reason')} required>
                <Textarea
                  required
                  maxLength={500}
                  value={reason}
                  disabled={review.isPending}
                  onChange={(event) => setReason(event.target.value)}
                />
              </FormField>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                disabled={review.isPending}
                onClick={() => setDecision(null)}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                variant={decision === 'rejected' ? 'destructive' : 'primary'}
                disabled={review.isPending || (decision === 'rejected' && !reason.trim())}
              >
                {t(
                  review.isPending
                    ? 'common.loading'
                    : decision === 'active'
                      ? 'umkm.approve'
                      : 'umkm.reject',
                )}
              </Button>
            </div>
          </form>
        </BusinessDialog>
      )}
    </div>
  );
}
