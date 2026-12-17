import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import {
  cancelApprovalRequest,
  decideApprovalRequest,
  listPendingApprovals,
  type PendingApproval,
} from './api';

/** What waits for approval and is not a cash expense, a waiver or an asset loan (those have their own screens). */
export function ApprovalQueuePage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['approvals', 'pending'], queryFn: listPendingApprovals });

  const [toApprove, setToApprove] = useState<PendingApproval | null>(null);
  const [toReject, setToReject] = useState<PendingApproval | null>(null);
  const [toCancel, setToCancel] = useState<PendingApproval | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>, success: string, close: () => void) {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      close();
      await queryClient.invalidateQueries({ queryKey: ['approvals'] });
      await queryClient.invalidateQueries({ queryKey: ['billing'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setBusy(false);
    }
  }

  const items = query.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Persetujuan"
        subtitle="Pembatalan kuitansi dan penerbitan iuran yang menunggu persetujuan menurut Matriks Persetujuan."
      />

      {query.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-6 w-6" aria-hidden="true" />}
          title="Tidak ada yang menunggu persetujuan"
          description="Permintaan yang butuh persetujuan akan muncul di sini."
        />
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id}>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{item.title}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <p className="text-text">{item.detail}</p>
                  <p className="text-text-muted">
                    Diajukan {item.requested_by_name} · {formatDateTime(item.created_at)} · <Money amount={item.amount} />
                  </p>
                  <p className="font-medium text-text">
                    {item.next_approvers.length > 0
                      ? `Menunggu tingkat ${item.level_done + 1}: ${item.next_approvers.map((a) => a.name).join(' atau ')}`
                      : 'Menunggu persetujuan'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {item.can_decide ? (
                      <>
                        <Button type="button" size="sm" aria-label={`Setujui ${item.title}`} onClick={() => setToApprove(item)}>
                          Setujui
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Tolak ${item.title}`}
                          onClick={() => {
                            setReason('');
                            setToReject(item);
                          }}
                        >
                          Tolak
                        </Button>
                      </>
                    ) : (
                      <p className="text-text-muted">
                        {item.mine
                          ? 'Anda yang mengajukan; orang lain yang memutuskan.'
                          : 'Anda tidak termasuk penyetuju untuk tingkat ini.'}
                      </p>
                    )}
                    {item.mine ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Batalkan permintaan ${item.title}`}
                        onClick={() => setToCancel(item)}
                      >
                        Batalkan permintaan
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={toApprove !== null}
        onOpenChange={(next) => {
          if (!next && !busy) setToApprove(null);
        }}
        title={`Setujui ${toApprove?.title ?? ''}?`}
        description="Bila ini tingkat terakhir, tindakannya langsung dijalankan. Keputusan Anda dicatat."
        confirmLabel="Setujui"
        loading={busy}
        onConfirm={() =>
          toApprove &&
          void run(() => decideApprovalRequest(toApprove.id, 'approve'), 'Persetujuan dicatat.', () => setToApprove(null))
        }
      />

      <ConfirmDialog
        open={toCancel !== null}
        onOpenChange={(next) => {
          if (!next && !busy) setToCancel(null);
        }}
        title="Batalkan permintaan ini?"
        description="Permintaan ditutup dan tidak dijalankan. Anda bisa mengajukannya lagi nanti."
        confirmLabel="Batalkan permintaan"
        variant="destructive"
        loading={busy}
        onConfirm={() =>
          toCancel && void run(() => cancelApprovalRequest(toCancel.id), 'Permintaan dibatalkan.', () => setToCancel(null))
        }
      />

      <Dialog open={toReject !== null} onOpenChange={(next) => !next && !busy && setToReject(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tolak {toReject?.title}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!toReject || !reason.trim()) return;
              void run(() => decideApprovalRequest(toReject.id, 'reject', reason), 'Permintaan ditolak.', () => setToReject(null));
            }}
          >
            <FormField label="Alasan penolakan" required>
              <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} required />
            </FormField>
            <Button type="submit" variant="destructive" className="w-full" loading={busy} disabled={!reason.trim()}>
              Tolak permintaan
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
