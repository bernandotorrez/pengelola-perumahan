import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, FileText, History } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Chip } from '@heroui/react';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDateTime, formatRupiah } from '@/lib/format';
import { cancelPendingPayment, listMyBillingUnits, listUnitPayments } from './api';

export function ResidentPaymentHistoryPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const unitsQuery = useQuery({
    queryKey: ['billing', 'my-units'],
    queryFn: listMyBillingUnits,
  });

  const preferredUnitIds = claims?.occupied_unit_ids?.length
    ? claims.occupied_unit_ids
    : (claims?.owned_unit_ids ?? []);
  const myUnit = (unitsQuery.data ?? []).find(
    (u) => preferredUnitIds.length === 0 || preferredUnitIds.includes(u.id),
  );
  const unitId = myUnit?.id ?? '';

  const paymentsQuery = useQuery({
    queryKey: ['billing', 'unit-payments', unitId],
    queryFn: () => listUnitPayments(unitId),
    enabled: Boolean(unitId),
  });

  async function handleCancel(paymentId: string) {
    setCancellingId(paymentId);
    try {
      await cancelPendingPayment(paymentId);
      toast.success('Pembayaran dibatalkan. Tagihan kembali berstatus belum dibayar.');
      void queryClient.invalidateQueries({ queryKey: ['billing'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setCancellingId(null);
    }
  }

  const payments = paymentsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link to="/tagihan">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Tagihan</span>
        </Link>
      </Button>

      <PageHeader
        title="Riwayat Pembayaran"
        subtitle="Pantau status konfirmasi transfer dan unduh kuitansi resmi Anda."
      />

      {paymentsQuery.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : payments.length === 0 ? (
        <EmptyState
          icon={<History className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada riwayat pembayaran"
        />
      ) : (
        <div className="space-y-3">
          {payments.map((p) => (
            <Card key={p.id}>
              <CardContent className="space-y-3 pt-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="num text-lg font-bold text-text">
                      <Money amount={p.amount} />
                    </p>
                    <p className="text-sm text-text-muted">
                      {t(`enums.payment_method.${p.method}`)} · {formatDateTime(p.created_at)}
                    </p>
                  </div>
                  <StatusBadge domain="payment" value={p.status} />
                </div>

                {(p.installments?.length ?? 0) > 0 ? (
                  <ul className="space-y-1.5">
                    {p.installments.map((inst) => (
                      <li key={inst.billId} className="flex flex-wrap items-center gap-2 text-sm text-text-muted">
                        <span className="text-text">{inst.label}</span>
                        <Chip
                          variant="soft"
                          size="md"
                          color="accent"
                          className="min-h-[26px] rounded-full bg-info-soft px-2.5 text-xs font-semibold text-info-text"
                        >
                          {t('installments.historyBadge', { number: inst.number })}
                        </Chip>
                        <span className="num">
                          {inst.remaining > 0
                            ? t('installments.historyRemaining', { amount: formatRupiah(inst.remaining) })
                            : t('installments.historySettled')}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {p.status === 'rejected' && p.rejection_reason ? (
                  <p className="rounded-[8px] bg-danger-soft px-3 py-2 text-sm text-danger-text">
                    Alasan penolakan: {p.rejection_reason}
                  </p>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  {p.status === 'pending' ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      loading={cancellingId === p.id}
                      onClick={() => handleCancel(p.id)}
                    >
                      Batalkan Kiriman
                    </Button>
                  ) : null}

                  {p.receipt ? (
                    <Button asChild size="sm" variant="primary">
                      <Link to="/kuitansi/$id" params={{ id: p.receipt.id }}>
                        <FileText className="h-4 w-4" aria-hidden="true" />
                        <span>Kuitansi ({p.receipt.number})</span>
                      </Link>
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
